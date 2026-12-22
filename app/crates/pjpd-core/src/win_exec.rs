//! Windows shell open command template parsing and argument substitution.

use std::path::Path;

/// Parsed Windows shell command template (executable + argument templates).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommandTemplate {
    pub executable: String,
    pub args: Vec<String>,
}

/// Parses a Windows `shell\open\command` string (e.g. `"C:\Program Files\App\app.exe" --flag "%1"`)
/// into an executable path and argument tokens.
pub fn parse_command_template(cmd: &str) -> Option<CommandTemplate> {
    let tokens = split_windows_command_line(cmd);
    let mut iter = tokens.into_iter();
    let executable = iter.next()?;
    if executable.trim().is_empty() {
        return None;
    }
    let args: Vec<String> = iter.collect();
    Some(CommandTemplate { executable, args })
}

/// Substitutes `%1`, `%L`, `%l`, and `%*` placeholders in a command template with `target`.
/// If no argument contains a placeholder, `target` is appended at the end.
pub fn substitute_target(template: &CommandTemplate, target: &Path) -> Vec<String> {
    let target_str = target.to_string_lossy();
    let mut replaced_any = false;
    let mut out = Vec::with_capacity(template.args.len() + 1);

    for arg in &template.args {
        let (replaced, did_replace) = replace_placeholders(arg, &target_str);
        if did_replace {
            replaced_any = true;
        }
        out.push(replaced);
    }

    if !replaced_any {
        out.push(target_str.into_owned());
    }
    out
}

/// Formats a Windows Registry `shell\open\command` string `"<exe>" "%1"`.
pub fn format_registry_open_command(exe: &Path) -> Result<String, String> {
    let s = exe
        .to_str()
        .ok_or_else(|| "executable path is not valid UTF-8".to_string())?;
    if s.is_empty() {
        return Err("executable path is empty".to_string());
    }
    if s.contains('"') || s.contains('\r') || s.contains('\n') || s.contains('\0') {
        return Err(format!(
            "executable path contains unsupported characters: {s:?}"
        ));
    }
    Ok(format!("\"{s}\" \"%1\""))
}

fn replace_placeholders(arg: &str, target: &str) -> (String, bool) {
    let mut out = String::with_capacity(arg.len());
    let mut chars = arg.chars().peekable();
    let mut did = false;

    while let Some(c) = chars.next() {
        if c == '%' {
            if let Some(&next) = chars.peek() {
                if matches!(next, '1' | 'L' | 'l' | '*') {
                    chars.next();
                    out.push_str(target);
                    did = true;
                    continue;
                }
            }
        }
        out.push(c);
    }
    (out, did)
}

/// Splits a Win32 `CreateProcessW`-style command line into argv tokens.
pub fn split_windows_command_line(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let bytes = input.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }

        let mut cur = String::new();
        let mut in_quotes = false;

        while i < bytes.len() {
            let ch = input[i..].chars().next().unwrap();
            if !in_quotes && ch.is_ascii_whitespace() {
                break;
            }
            if ch == '\\' {
                let mut slashes = 0usize;
                while i < bytes.len() && bytes[i] == b'\\' {
                    slashes += 1;
                    i += 1;
                }
                if i < bytes.len() && bytes[i] == b'"' {
                    for _ in 0..(slashes / 2) {
                        cur.push('\\');
                    }
                    if slashes % 2 == 1 {
                        cur.push('"');
                        i += 1;
                    } else {
                        in_quotes = !in_quotes;
                        i += 1;
                    }
                } else {
                    for _ in 0..slashes {
                        cur.push('\\');
                    }
                }
                continue;
            }
            if ch == '"' {
                if in_quotes && i + 1 < bytes.len() && bytes[i + 1] == b'"' {
                    cur.push('"');
                    i += 2;
                } else {
                    in_quotes = !in_quotes;
                    i += 1;
                }
                continue;
            }
            cur.push(ch);
            i += ch.len_utf8();
        }
        args.push(cur);
    }

    args
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_quoted_vscode_command() {
        let tpl = parse_command_template(
            r#""C:\Users\Alice Smith\AppData\Local\Programs\Microsoft VS Code\Code.exe" --reuse-window "%1""#,
        )
        .unwrap();
        assert_eq!(
            tpl.executable,
            r"C:\Users\Alice Smith\AppData\Local\Programs\Microsoft VS Code\Code.exe"
        );
        assert_eq!(tpl.args, vec!["--reuse-window", "%1"]);
    }

    #[test]
    fn parses_unquoted_notepad_command() {
        let tpl = parse_command_template(r"C:\Windows\System32\notepad.exe %L").unwrap();
        assert_eq!(tpl.executable, r"C:\Windows\System32\notepad.exe");
        assert_eq!(tpl.args, vec!["%L"]);
    }

    #[test]
    fn substitutes_placeholders_or_appends_target() {
        let tpl = parse_command_template(r#""C:\Tools\editor.exe" -n "%1""#).unwrap();
        assert_eq!(
            substitute_target(&tpl, Path::new(r"C:\My Docs\arch diagram.json")),
            vec!["-n", r"C:\My Docs\arch diagram.json"]
        );

        let no_ph = parse_command_template(r#""C:\Tools\editor.exe" --open"#).unwrap();
        assert_eq!(
            substitute_target(&no_ph, Path::new(r"C:\a.json")),
            vec!["--open", r"C:\a.json"]
        );
    }

    #[test]
    fn formats_registry_open_command_safely() {
        assert_eq!(
            format_registry_open_command(Path::new(r"C:\Program Files\pJPD\pjpd-app.exe")).unwrap(),
            r#""C:\Program Files\pJPD\pjpd-app.exe" "%1""#
        );
        assert!(format_registry_open_command(Path::new("bad\"path.exe")).is_err());
        assert!(format_registry_open_command(Path::new("")).is_err());
    }
}
