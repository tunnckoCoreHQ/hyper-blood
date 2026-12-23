{
  description = "Blood and Clang for hyper-blood";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
      blood = pkgs.stdenv.mkDerivation rec {
        pname = "blood";
        version = "0.0.19";
        src = pkgs.fetchurl {
          url = "https://github.com/anomalyco/blood/releases/download/v${version}/blood-${version}-linux-x86_64.tar.gz";
          sha256 = "1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8";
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
