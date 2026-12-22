#[cfg(windows)]
mod win_reg;

use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

use clap::{Parser, Subcommand};
use pjpd_core::config::{
    command_is_open_with_stub, command_targets_self, default_config_path, load_config,
    load_config_strict, resolve_fallback, save_config, DispatcherConfig,
};
use pjpd_core::registry::{
    apply_register_plan, apply_unregister_plan, build_register_plan, build_unregister_plan,
    format_register_plan_dry_run, format_unregister_plan_dry_run, RegistrationOptions,
    RegistryStore, PROGID_DIAGRAM, PROGID_DISPATCHER,
};

#[derive(Debug, Parser)]
#[command(
    name = "pjpd",
    version,
    about = "pJPD desktop launcher and Windows File Explorer integration CLI"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Debug, Subcommand)]
enum Commands {
    /// Register per-user (HKCU) Windows file associations for .pjpdjson and optional .json dispatcher.
    Register {
        /// Also register pjpd-open.exe as an optional .json dispatcher and capture the existing .json handler.
        #[arg(long)]
        json_dispatcher: bool,

        /// Explicit fallback command for non-pJPD .json files (e.g. "\"C:\\Path\\Code.exe\" \"%1\"").
        #[arg(long)]
        fallback: Option<String>,

        /// Override path to pjpd-app.exe (defaults to sibling of pjpd.exe).
        #[arg(long)]
        app_exe: Option<PathBuf>,

        /// Override path to pjpd-open.exe (defaults to sibling of pjpd.exe).
        #[arg(long)]
        open_exe: Option<PathBuf>,

        /// Open Windows Default Apps settings after registration (when --json-dispatcher is set).
        #[arg(long)]
        open_settings: bool,

        /// Print planned HKCU registry and dispatcher config changes without writing anything.
        #[arg(long)]
        dry_run: bool,
    },

    /// Remove pJPD-owned per-user (HKCU) Windows file associations.
    Unregister {
        /// Print planned HKCU registry removals without writing anything.
        #[arg(long)]
        dry_run: bool,
    },

    /// Show current registration state, executable paths, and .json dispatcher status.
    Status,

    /// Open a local diagram file in a new pJPD desktop window.
    Open {
        /// Path to the diagram file (.pjpdjson, .pjpd.json, or .json).
        file: PathBuf,
    },
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    let res = match cli.command {
        Commands::Register {
            json_dispatcher,
            fallback,
            app_exe,
            open_exe,
            open_settings,
            dry_run,
        } => cmd_register(
            json_dispatcher,
            fallback,
            app_exe,
            open_exe,
            open_settings,
            dry_run,
        ),
        Commands::Unregister { dry_run } => cmd_unregister(dry_run),
        Commands::Status => cmd_status(),
        Commands::Open { file } => cmd_open(&file),
    };

    match res {
        Ok(()) => ExitCode::SUCCESS,
        Err(msg) => {
            eprintln!("error: {msg}");
            ExitCode::FAILURE
        }
    }
}

fn resolve_sibling(override_path: Option<PathBuf>, name: &str) -> PathBuf {
    if let Some(p) = override_path {
        return absolutize(p);
    }
    if let Ok(me) = std::env::current_exe() {
        if let Some(dir) = me.parent() {
            return dir.join(name);
        }
    }
    PathBuf::from(name)
}

fn absolutize(path: PathBuf) -> PathBuf {
    if path.is_absolute() {
        path
    } else if let Ok(cwd) = std::env::current_dir() {
        cwd.join(path)
    } else {
        path
    }
}

fn cmd_register(
    json_dispatcher: bool,
    fallback: Option<String>,
    app_exe: Option<PathBuf>,
    open_exe: Option<PathBuf>,
    open_settings: bool,
    dry_run: bool,
) -> Result<(), String> {
    #[cfg(windows)]
    let (app_name, open_name) = ("pjpd-app.exe", "pjpd-open.exe");
    #[cfg(not(windows))]
    let (app_name, open_name) = ("pjpd-app", "pjpd-open");

    let app_path = resolve_sibling(app_exe, app_name);
    let open_path = resolve_sibling(open_exe, open_name);

    if let Some(ref fb) = fallback {
        if command_targets_self(fb, Some(&open_path)) {
            return Err(
                "refusing to set --fallback to pjpd-open (would cause an infinite dispatch loop)"
                    .to_string(),
            );
        }
    }

    let opts = RegistrationOptions {
        app_exe: app_path.clone(),
        open_exe: if json_dispatcher {
            Some(open_path.clone())
        } else {
            None
        },
        include_json_dispatcher: json_dispatcher,
    };

    let plan = build_register_plan(&opts)?;
    let cfg_path = default_config_path();
    let planned_cfg = if json_dispatcher {
        Some(prepare_dispatcher_config(
            cfg_path.as_deref(),
            fallback.as_deref(),
            &open_path,
        ))
    } else {
        None
    };

    if dry_run {
        println!("# Dry run: planned HKCU registry operations");
        print!("{}", format_register_plan_dry_run(&plan));
        if let (Some(path), Some(cfg)) = (&cfg_path, &planned_cfg) {
            let pretty = serde_json::to_string_pretty(cfg).unwrap_or_default();
            println!(
                "\n# Dry run: planned dispatcher config ({})",
                path.display()
            );
            println!("{pretty}");
        }
        return Ok(());
    }

    #[cfg(windows)]
    {
        if !app_path.is_file() {
            eprintln!(
                "warning: {} does not exist yet at this path",
                app_path.display()
            );
        }
        if json_dispatcher && !open_path.is_file() {
            eprintln!(
                "warning: {} does not exist yet at this path",
                open_path.display()
            );
        }

        if let (Some(path), Some(cfg)) = (&cfg_path, &planned_cfg) {
            save_config(path, cfg)
                .map_err(|e| format!("failed to write {}: {e}", path.display()))?;
            println!("Saved dispatcher config: {}", path.display());
        }

        let mut store = win_reg::HkcuRegistryStore;
        apply_register_plan(&mut store, &plan)
            .map_err(|e| format!("failed to write HKCU registry entries: {e}"))?;
        win_reg::notify_assoc_changed();

        println!(
            "Registered per-user file associations for {} (.pjpdjson, .json Open With, context menu).",
            app_path.display()
        );

        if json_dispatcher {
            println!();
            println!("Registered pJPD JSON Dispatcher ({}).", open_path.display());
            println!("To route .json files through the dispatcher on Windows 10/11:");
            println!("  1. Open Settings -> Apps -> Default apps -> choose .json");
            println!("  2. Select \"pJPD JSON Dispatcher\" once.");
            println!("  (Or right-click any .json file -> Open with -> Choose another app -> pJPD JSON Dispatcher -> Always.)");
            if open_settings {
                win_reg::open_default_apps_settings();
            }
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = open_settings;
        Err("Windows registry registration is only supported on Windows (use --dry-run to inspect the plan).".to_string())
    }
}

fn prepare_dispatcher_config(
    cfg_path: Option<&Path>,
    explicit_fallback: Option<&str>,
    open_path: &Path,
) -> DispatcherConfig {
    let mut cfg = cfg_path.map(load_config).unwrap_or_default();

    #[cfg(windows)]
    let existing_json_cmd = win_reg::query_json_open_command();
    #[cfg(not(windows))]
    let existing_json_cmd: Option<String> = None;

    let usable_existing = existing_json_cmd.as_deref().filter(|cmd| {
        !command_targets_self(cmd, Some(open_path)) && !command_is_open_with_stub(cmd)
    });

    if let Some(existing) = usable_existing {
        if cfg.original_json_command.is_none() {
            cfg.original_json_command = Some(existing.to_string());
        }
    }

    if let Some(fb) = explicit_fallback {
        cfg.fallback_command = Some(fb.to_string());
    } else if cfg.fallback_command.is_none() {
        if let Some(existing) = usable_existing {
            cfg.fallback_command = Some(existing.to_string());
        }
    }

    cfg
}

fn cmd_unregister(dry_run: bool) -> Result<(), String> {
    let plan = build_unregister_plan();
    if dry_run {
        println!("# Dry run: planned HKCU registry removals");
        print!("{}", format_unregister_plan_dry_run(&plan));
        return Ok(());
    }

    #[cfg(windows)]
    {
        let mut store = win_reg::HkcuRegistryStore;
        apply_unregister_plan(&mut store, &plan)
            .map_err(|e| format!("failed to remove HKCU registry entries: {e}"))?;
        win_reg::notify_assoc_changed();
        println!("Removed pJPD per-user file associations from HKCU.");
        Ok(())
    }

    #[cfg(not(windows))]
    {
        Err("Windows registry unregistration is only supported on Windows (use --dry-run to inspect the plan).".to_string())
    }
}

fn cmd_status() -> Result<(), String> {
    #[cfg(windows)]
    let (app_name, open_name) = ("pjpd-app.exe", "pjpd-open.exe");
    #[cfg(not(windows))]
    let (app_name, open_name) = ("pjpd-app", "pjpd-open");

    let app_path = resolve_sibling(None, app_name);
    let open_path = resolve_sibling(None, open_name);

    println!(
        "pjpd-app : {} ({})",
        app_path.display(),
        if app_path.is_file() {
            "found"
        } else {
            "missing"
        }
    );
    println!(
        "pjpd-open: {} ({})",
        open_path.display(),
        if open_path.is_file() {
            "found"
        } else {
            "missing"
        }
    );

    #[cfg(windows)]
    {
        let store = win_reg::HkcuRegistryStore;
        let pjpdjson = store
            .get_sz(r"Software\Classes\.pjpdjson", None)
            .ok()
            .flatten();
        let diagram_cmd = store
            .get_sz(r"Software\Classes\pJPD.Diagram\shell\open\command", None)
            .ok()
            .flatten();
        let disp_cmd = store
            .get_sz(
                r"Software\Classes\pJPD.JsonDispatcher\shell\open\command",
                None,
            )
            .ok()
            .flatten();
        let openwith_app = store
            .get_sz(
                r"Software\Classes\.json\OpenWithProgids",
                Some(PROGID_DIAGRAM),
            )
            .ok()
            .flatten()
            .is_some();
        let openwith_disp = store
            .get_sz(
                r"Software\Classes\.json\OpenWithProgids",
                Some(PROGID_DISPATCHER),
            )
            .ok()
            .flatten()
            .is_some();
        let ctx_menu = store
            .get_sz(
                r"Software\Classes\SystemFileAssociations\.json\shell\OpenWithPJPD\command",
                None,
            )
            .ok()
            .flatten();
        let current_json = win_reg::query_json_open_command();

        println!();
        println!("HKCU Registration:");
        println!(
            "  .pjpdjson ProgID          : {}",
            pjpdjson.as_deref().unwrap_or("(not registered)")
        );
        println!(
            "  pJPD.Diagram command      : {}",
            diagram_cmd.as_deref().unwrap_or("(not registered)")
        );
        println!(
            "  pJPD.JsonDispatcher cmd   : {}",
            disp_cmd.as_deref().unwrap_or("(not registered)")
        );
        println!("  .json OpenWith (pJPD)     : {openwith_app}");
        println!("  .json OpenWith (Dispatch) : {openwith_disp}");
        println!(
            "  .json Context Menu        : {}",
            ctx_menu.as_deref().unwrap_or("(not registered)")
        );
        println!(
            "  Windows .json active cmd  : {}",
            current_json.as_deref().unwrap_or("(none)")
        );
    }

    #[cfg(not(windows))]
    {
        let _ = (PROGID_DIAGRAM, PROGID_DISPATCHER);
        println!("\nHKCU Registration: (Windows only)");
    }

    println!();
    match default_config_path() {
        Some(cfg_path) => {
            println!("Dispatcher Config: {}", cfg_path.display());
            match load_config_strict(&cfg_path) {
                Ok(cfg) => {
                    println!("  check_content        : {}", cfg.check_content);
                    println!(
                        "  fallback_command     : {}",
                        cfg.fallback_command.as_deref().unwrap_or("(none)")
                    );
                    println!(
                        "  original_json_command: {}",
                        cfg.original_json_command.as_deref().unwrap_or("(none)")
                    );
                    let resolved = resolve_fallback(&cfg, Some(&open_path), |p| p.is_file());
                    println!(
                        "  fallback status      : {}",
                        if resolved.is_some() {
                            "valid"
                        } else {
                            "inactive (will show Windows Open With dialog)"
                        }
                    );
                }
                Err(_) => {
                    println!("  status               : (not created; defaults apply)");
                }
            }
        }
        None => println!("Dispatcher Config: (could not resolve config path)"),
    }

    Ok(())
}

fn cmd_open(file: &Path) -> Result<(), String> {
    if !file.exists() {
        return Err(format!("file not found: {}", file.display()));
    }
    #[cfg(windows)]
    let app_name = "pjpd-app.exe";
    #[cfg(not(windows))]
    let app_name = "pjpd-app";

    let app_path = resolve_sibling(None, app_name);
    let abs_file = absolutize(file.to_path_buf());
    Command::new(&app_path)
        .arg(&abs_file)
        .spawn()
        .map_err(|e| format!("failed to launch {}: {e}", app_path.display()))?;
    Ok(())
}
