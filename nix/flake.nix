{
  description = "Development shell for arch-diagram-editor (headless Chromium, ImageMagick, PowerShell, Python, shellcheck)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
  };

  outputs =
    { nixpkgs, ... }:
    let
      inherit (nixpkgs) lib;

      # nixpkgs chromium is available on Linux
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = lib.genAttrs systems;

      fontsConfFor =
        pkgs:
        pkgs.makeFontsConf {
          fontDirectories = [
            pkgs.noto-fonts-cjk-sans
            pkgs.dejavu_fonts
          ];
        };
    in
    {
      devShells = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = pkgs.mkShellNoCC {
            packages = [
              pkgs.chromium
              pkgs.powershell
              pkgs.python3
              pkgs.imagemagick
              pkgs.shellcheck
              pkgs.shfmt
            ];
            shellHook = ''
              export FONTCONFIG_FILE=${fontsConfFor pkgs}
            '';
          };
        }
      );

      formatter = forAllSystems (system: nixpkgs.legacyPackages.${system}.nixfmt);
    };
}
