{
  description = "Blood and Clang for hyper-blood";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
      # workspace.blood has the version and the checksum. Its text goes on one line, because `.` does not match a newline.
      workspace = builtins.replaceStrings [ "\n" ] [ " " ] (builtins.readFile ./workspace.blood);
      pin = builtins.match ".*// sha256: ([0-9a-f]+) +toolchain: \"([0-9.]+)\".*" workspace;
      blood = pkgs.stdenv.mkDerivation rec {
        pname = "blood";
        version = builtins.elemAt pin 1;
        src = pkgs.fetchurl {
          url = "https://github.com/anomalyco/blood/releases/download/v${version}/blood-${version}-linux-x86_64.tar.gz";
          sha256 = builtins.elemAt pin 0;
        };
        sourceRoot = ".";
        # Blood refuses a std-store that another binary built, and patchelf makes it another binary.
        # So the binary stays as released, and NixOS runs it through programs.nix-ld.
        dontFixup = true;
        # std-store has to stay beside the binary.
        installPhase = "mkdir -p $out/bin && cp -r blood std-store share $out/bin/";
      };
    in
    {
      packages.x86_64-linux.default = blood;
      devShells.x86_64-linux.default = pkgs.mkShell {
        # Blood would pick the bare Clang, which does not find libgcc on NixOS.
        BLOOD_CC = "${pkgs.clang}/bin/clang";
        packages = [ blood pkgs.clang pkgs.lld pkgs.git pkgs.curl ];
      };
    };
}
