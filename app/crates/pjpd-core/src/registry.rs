//! Pure per-user (`HKCU`) Windows Registry plan for pJPD file associations,
//! OpenWithProgids, right-click context menu, and optional `.json` dispatcher.

use std::collections::BTreeMap;
use std::io;
use std::path::PathBuf;

use crate::win_exec::format_registry_open_command;

pub const PROGID_DIAGRAM: &str = "pJPD.Diagram";
pub const PROGID_DISPATCHER: &str = "pJPD.JsonDispatcher";
pub const EXT_PJPDJSON: &str = ".pjpdjson";
pub const EXT_JSON: &str = ".json";

/// Registry string value to write under `HKCU`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RegValue {
    /// Non-empty `REG_SZ`.
    Sz(String),
    /// Empty `REG_SZ` (used for `OpenWithProgids` and `SupportedTypes` markers).
    EmptySz,
}

impl RegValue {
    pub fn as_str(&self) -> &str {
        match self {
            RegValue::Sz(s) => s.as_str(),
            RegValue::EmptySz => "",
        }
    }
}

/// A single `HKCU` set-value operation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RegSetOp {
    /// Subkey path relative to `HKCU` (e.g. `Software\Classes\.pjpdjson`).
    pub subkey: String,
    /// Value name (`None` means the `(Default)` value).
    pub value_name: Option<String>,
    pub value: RegValue,
}

/// Complete per-user `HKCU` cleanup plan for `pjpd unregister`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RegDeletePlan {
    /// Keys deleted recursively (strictly pJPD-owned).
    pub delete_keys: Vec<String>,
    /// Individual values deleted from shared Windows keys (`(subkey, value_name)`).
    pub delete_values: Vec<(String, String)>,
    /// Key deleted only if its `(Default)` value currently matches `expected_default`.
    pub conditional_delete_keys: Vec<(String, String)>,
}

/// Inputs for building a registration plan.
#[derive(Debug, Clone)]
pub struct RegistrationOptions {
    pub app_exe: PathBuf,
    pub open_exe: Option<PathBuf>,
    pub include_json_dispatcher: bool,
}

/// Builds the complete list of `HKCU` registry writes for `pjpd register`.
pub fn build_register_plan(opts: &RegistrationOptions) -> Result<Vec<RegSetOp>, String> {
    let app_cmd = format_registry_open_command(&opts.app_exe)?;
    let app_exe_str = opts
        .app_exe
        .to_str()
        .ok_or_else(|| "app_exe path is not valid UTF-8".to_string())?;
    let icon_val = format!("{app_exe_str},0");

    let mut ops = vec![
        // 1. Direct `.pjpdjson` association -> pJPD.Diagram
        set_default(r"Software\Classes\.pjpdjson", PROGID_DIAGRAM),
        set_sz(
            r"Software\Classes\.pjpdjson",
            "Content Type",
            "application/vnd.pjpd+json",
        ),
        set_sz(r"Software\Classes\.pjpdjson", "PerceivedType", "document"),
        set_empty(
            r"Software\Classes\.pjpdjson\OpenWithProgids",
            PROGID_DIAGRAM,
        ),
        // 2. ProgID `pJPD.Diagram`
        set_default(
            r"Software\Classes\pJPD.Diagram",
            "pJPD Architecture Diagram",
        ),
        set_default(r"Software\Classes\pJPD.Diagram\DefaultIcon", &icon_val),
        set_default(
            r"Software\Classes\pJPD.Diagram\shell\open\command",
            &app_cmd,
        ),
        // 3. `Applications\pjpd-app.exe` (registers pJPD in Windows "Open With" dialog)
        set_sz(
            r"Software\Classes\Applications\pjpd-app.exe",
            "FriendlyAppName",
            "pJPD",
        ),
        set_default(
            r"Software\Classes\Applications\pjpd-app.exe\DefaultIcon",
            &icon_val,
        ),
        set_empty(
            r"Software\Classes\Applications\pjpd-app.exe\SupportedTypes",
            EXT_PJPDJSON,
        ),
        set_empty(
            r"Software\Classes\Applications\pjpd-app.exe\SupportedTypes",
            EXT_JSON,
        ),
        set_default(
            r"Software\Classes\Applications\pjpd-app.exe\shell\open\command",
            &app_cmd,
        ),
        // 4. Add `pJPD.Diagram` as an OpenWith candidate for `.json`
        set_empty(r"Software\Classes\.json\OpenWithProgids", PROGID_DIAGRAM),
        // 5. Right-click context menu for `.json` ("Open with pJPD")
        set_default(
            r"Software\Classes\SystemFileAssociations\.json\shell\OpenWithPJPD",
            "Open with pJPD",
        ),
        set_sz(
            r"Software\Classes\SystemFileAssociations\.json\shell\OpenWithPJPD",
            "Icon",
            &icon_val,
        ),
        set_default(
            r"Software\Classes\SystemFileAssociations\.json\shell\OpenWithPJPD\command",
            &app_cmd,
        ),
        // 6. RegisteredApplications / Capabilities for Windows Default Apps UI
        set_sz(r"Software\pJPD\Capabilities", "ApplicationName", "pJPD"),
        set_sz(
            r"Software\pJPD\Capabilities",
            "ApplicationDescription",
            "pJPD interactive architecture diagram editor",
        ),
        set_sz(
            r"Software\pJPD\Capabilities\FileAssociations",
            EXT_PJPDJSON,
            PROGID_DIAGRAM,
        ),
        set_sz(
            r"Software\pJPD\Capabilities\FileAssociations",
            EXT_JSON,
            PROGID_DIAGRAM,
        ),
        set_sz(
            r"Software\RegisteredApplications",
            "pJPD",
            r"Software\pJPD\Capabilities",
        ),
    ];

    if opts.include_json_dispatcher {
        let open_exe = opts.open_exe.as_deref().ok_or_else(|| {
            "open_exe path is required when include_json_dispatcher is enabled".to_string()
        })?;
        let open_cmd = format_registry_open_command(open_exe)?;

        ops.extend([
            // ProgID `pJPD.JsonDispatcher`
            set_default(
                r"Software\Classes\pJPD.JsonDispatcher",
                "pJPD JSON Dispatcher",
            ),
            set_default(
                r"Software\Classes\pJPD.JsonDispatcher\DefaultIcon",
                &icon_val,
            ),
            set_default(
                r"Software\Classes\pJPD.JsonDispatcher\shell\open\command",
                &open_cmd,
            ),
            // `Applications\pjpd-open.exe`
            set_sz(
                r"Software\Classes\Applications\pjpd-open.exe",
                "FriendlyAppName",
                "pJPD JSON Dispatcher",
            ),
            set_empty(
                r"Software\Classes\Applications\pjpd-open.exe\SupportedTypes",
                EXT_JSON,
            ),
            set_default(
                r"Software\Classes\Applications\pjpd-open.exe\shell\open\command",
                &open_cmd,
            ),
            // `.json\OpenWithProgids`
            set_empty(r"Software\Classes\.json\OpenWithProgids", PROGID_DISPATCHER),
            // RegisteredApplications / Capabilities for Default Apps UI
            set_sz(
                r"Software\pJPD\DispatcherCapabilities",
                "ApplicationName",
                "pJPD JSON Dispatcher",
            ),
            set_sz(
                r"Software\pJPD\DispatcherCapabilities",
                "ApplicationDescription",
                "Opens pJPD diagrams in pJPD and forwards other JSON files to your default editor",
            ),
            set_sz(
                r"Software\pJPD\DispatcherCapabilities\FileAssociations",
                EXT_JSON,
                PROGID_DISPATCHER,
            ),
            set_sz(
                r"Software\RegisteredApplications",
                "pJPD.JsonDispatcher",
                r"Software\pJPD\DispatcherCapabilities",
            ),
        ]);
    }

    Ok(ops)
}

/// Builds the cleanup plan for `pjpd unregister`.
/// Never deletes shared Windows keys like `.json` or `RegisteredApplications`.
pub fn build_unregister_plan() -> RegDeletePlan {
    RegDeletePlan {
        delete_keys: vec![
            r"Software\Classes\pJPD.Diagram".to_string(),
            r"Software\Classes\pJPD.JsonDispatcher".to_string(),
            r"Software\Classes\Applications\pjpd-app.exe".to_string(),
            r"Software\Classes\Applications\pjpd-open.exe".to_string(),
            r"Software\Classes\SystemFileAssociations\.json\shell\OpenWithPJPD".to_string(),
            r"Software\pJPD".to_string(),
        ],
        delete_values: vec![
            (
                r"Software\Classes\.json\OpenWithProgids".to_string(),
                PROGID_DIAGRAM.to_string(),
            ),
            (
                r"Software\Classes\.json\OpenWithProgids".to_string(),
                PROGID_DISPATCHER.to_string(),
            ),
            (
                r"Software\RegisteredApplications".to_string(),
                "pJPD".to_string(),
            ),
            (
                r"Software\RegisteredApplications".to_string(),
                "pJPD.JsonDispatcher".to_string(),
            ),
        ],
        conditional_delete_keys: vec![(
            r"Software\Classes\.pjpdjson".to_string(),
            PROGID_DIAGRAM.to_string(),
        )],
    }
}

/// Formats a register plan for `--dry-run` output.
pub fn format_register_plan_dry_run(ops: &[RegSetOp]) -> String {
    let mut out = String::new();
    for op in ops {
        let name = op.value_name.as_deref().unwrap_or("(Default)");
        out.push_str(&format!(
            "SET HKCU\\{}\\{} = {:?}\n",
            op.subkey,
            name,
            op.value.as_str()
        ));
    }
    out
}

/// Formats an unregister plan for `--dry-run` output.
pub fn format_unregister_plan_dry_run(plan: &RegDeletePlan) -> String {
    let mut out = String::new();
    for (key, val) in &plan.delete_values {
        out.push_str(&format!("DELVAL HKCU\\{}\\{}\n", key, val));
    }
    for (key, expected) in &plan.conditional_delete_keys {
        out.push_str(&format!(
            "DELKEY-IF-DEFAULT HKCU\\{} (if (Default) == {:?})\n",
            key, expected
        ));
    }
    for key in &plan.delete_keys {
        out.push_str(&format!("DELTREE HKCU\\{}\n", key));
    }
    out
}

/// Abstract registry backend so registration logic can be tested without touching Windows `HKCU`.
pub trait RegistryStore {
    fn set_sz(&mut self, subkey: &str, name: Option<&str>, value: &str) -> io::Result<()>;
    fn get_sz(&self, subkey: &str, name: Option<&str>) -> io::Result<Option<String>>;
    fn delete_value(&mut self, subkey: &str, name: &str) -> io::Result<()>;
    fn delete_tree(&mut self, subkey: &str) -> io::Result<()>;
}

/// Applies all operations in a register plan to `store`.
pub fn apply_register_plan<S: RegistryStore>(store: &mut S, ops: &[RegSetOp]) -> io::Result<()> {
    for op in ops {
        store.set_sz(&op.subkey, op.value_name.as_deref(), op.value.as_str())?;
    }
    Ok(())
}

/// Applies an unregister plan to `store`.
pub fn apply_unregister_plan<S: RegistryStore>(
    store: &mut S,
    plan: &RegDeletePlan,
) -> io::Result<()> {
    for (subkey, value_name) in &plan.delete_values {
        store.delete_value(subkey, value_name)?;
    }
    for (subkey, expected_default) in &plan.conditional_delete_keys {
        if let Some(cur) = store.get_sz(subkey, None)? {
            if cur == *expected_default {
                store.delete_tree(subkey)?;
            }
        }
    }
    for subkey in &plan.delete_keys {
        store.delete_tree(subkey)?;
    }
    Ok(())
}

/// In-memory [`RegistryStore`] for unit tests.
#[derive(Debug, Default)]
pub struct InMemoryRegistryStore {
    /// `subkey -> (value_name_or_empty -> value)`
    pub keys: BTreeMap<String, BTreeMap<String, String>>,
}

impl RegistryStore for InMemoryRegistryStore {
    fn set_sz(&mut self, subkey: &str, name: Option<&str>, value: &str) -> io::Result<()> {
        self.keys
            .entry(subkey.to_string())
            .or_default()
            .insert(name.unwrap_or("").to_string(), value.to_string());
        Ok(())
    }

    fn get_sz(&self, subkey: &str, name: Option<&str>) -> io::Result<Option<String>> {
        Ok(self
            .keys
            .get(subkey)
            .and_then(|vals| vals.get(name.unwrap_or("")))
            .cloned())
    }

    fn delete_value(&mut self, subkey: &str, name: &str) -> io::Result<()> {
        if let Some(vals) = self.keys.get_mut(subkey) {
            vals.remove(name);
        }
        Ok(())
    }

    fn delete_tree(&mut self, subkey: &str) -> io::Result<()> {
        let prefix = format!("{subkey}\\");
        self.keys
            .retain(|k, _| k != subkey && !k.starts_with(&prefix));
        Ok(())
    }
}

fn set_default(subkey: &str, val: &str) -> RegSetOp {
    RegSetOp {
        subkey: subkey.to_string(),
        value_name: None,
        value: RegValue::Sz(val.to_string()),
    }
}

fn set_sz(subkey: &str, name: &str, val: &str) -> RegSetOp {
    RegSetOp {
        subkey: subkey.to_string(),
        value_name: Some(name.to_string()),
        value: RegValue::Sz(val.to_string()),
    }
}

fn set_empty(subkey: &str, name: &str) -> RegSetOp {
    RegSetOp {
        subkey: subkey.to_string(),
        value_name: Some(name.to_string()),
        value: RegValue::EmptySz,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn register_and_unregister_preserve_other_json_entries() {
        let mut store = InMemoryRegistryStore::default();
        store
            .set_sz(
                r"Software\Classes\.json\OpenWithProgids",
                Some("VSCode.json"),
                "",
            )
            .unwrap();
        store
            .set_sz(
                r"Software\RegisteredApplications",
                Some("OtherApp"),
                r"Software\OtherApp\Capabilities",
            )
            .unwrap();

        let opts = RegistrationOptions {
            app_exe: PathBuf::from(r"C:\Apps\pJPD\pjpd-app.exe"),
            open_exe: Some(PathBuf::from(r"C:\Apps\pJPD\pjpd-open.exe")),
            include_json_dispatcher: true,
        };
        let ops = build_register_plan(&opts).unwrap();
        apply_register_plan(&mut store, &ops).unwrap();

        assert_eq!(
            store
                .get_sz(r"Software\Classes\.pjpdjson", None)
                .unwrap()
                .as_deref(),
            Some(PROGID_DIAGRAM)
        );
        assert_eq!(
            store
                .get_sz(
                    r"Software\Classes\.json\OpenWithProgids",
                    Some(PROGID_DIAGRAM)
                )
                .unwrap()
                .as_deref(),
            Some("")
        );
        assert_eq!(
            store
                .get_sz(
                    r"Software\Classes\.json\OpenWithProgids",
                    Some(PROGID_DISPATCHER)
                )
                .unwrap()
                .as_deref(),
            Some("")
        );
        assert_eq!(
            store
                .get_sz(
                    r"Software\Classes\Applications\pjpd-app.exe\SupportedTypes",
                    Some(".json")
                )
                .unwrap()
                .as_deref(),
            Some("")
        );

        let del = build_unregister_plan();
        apply_unregister_plan(&mut store, &del).unwrap();

        // pJPD keys and values are gone.
        assert!(store
            .get_sz(r"Software\Classes\.pjpdjson", None)
            .unwrap()
            .is_none());
        assert!(store
            .get_sz(r"Software\Classes\pJPD.Diagram", None)
            .unwrap()
            .is_none());
        assert!(store
            .get_sz(
                r"Software\Classes\.json\OpenWithProgids",
                Some(PROGID_DIAGRAM)
            )
            .unwrap()
            .is_none());
        // Pre-existing non-pJPD entries remain intact.
        assert_eq!(
            store
                .get_sz(
                    r"Software\Classes\.json\OpenWithProgids",
                    Some("VSCode.json")
                )
                .unwrap()
                .as_deref(),
            Some("")
        );
        assert_eq!(
            store
                .get_sz(r"Software\RegisteredApplications", Some("OtherApp"))
                .unwrap()
                .as_deref(),
            Some(r"Software\OtherApp\Capabilities")
        );
    }

    #[test]
    fn unregister_keeps_pjpdjson_if_owned_by_another_app() {
        let mut store = InMemoryRegistryStore::default();
        store
            .set_sz(r"Software\Classes\.pjpdjson", None, "Other.ProgId")
            .unwrap();

        let del = build_unregister_plan();
        apply_unregister_plan(&mut store, &del).unwrap();

        assert_eq!(
            store
                .get_sz(r"Software\Classes\.pjpdjson", None)
                .unwrap()
                .as_deref(),
            Some("Other.ProgId")
        );
    }
}
