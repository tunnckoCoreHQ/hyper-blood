{
  description = "Blood and Clang for hyper-blood";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
      # workspace.blood has the version, the checksum, and the commit. Its text goes on one line, because `.` does not match a newline.
      workspace = builtins.replaceStrings [ "\n" ] [ " " ] (builtins.readFile ./workspace.blood);
      pin = builtins.match ".*// sha256: ([0-9a-f]+) +// commit: ([0-9a-f]+) +toolchain: \"([0-9.]+)\".*" workspace;
      # The way to seal the standard library again is from https://github.com/grisetio/blood-nix, see THIRD-PARTY-NOTICES.md.
      blood = pkgs.stdenvNoCC.mkDerivation rec {
        pname = "blood";
        version = builtins.elemAt pin 2;
        src = pkgs.fetchurl {
          url = "https://github.com/anomalyco/blood/releases/download/v${version}/blood-${version}-linux-x86_64.tar.gz";
          sha256 = builtins.elemAt pin 0;
        };
        source = builtins.fetchGit {
          url = "https://github.com/anomalyco/blood.git";
          ref = "refs/tags/v${version}";
          rev = builtins.elemAt pin 1;
          shallow = true;
        };
        nativeBuildInputs = [ pkgs.autoPatchelfHook pkgs.clang pkgs.lld ];
        dontUnpack = true;
        dontFixup = true;
        # Blood takes a std-store only from the binary that built it, and the patch makes it another
        # binary. So the patched one builds its own from the source of the same release. It has to
        # stay beside the binary.
        installPhase = ''
          mkdir -p $out/bin
          tar -xzf $src -C $out/bin --no-same-owner --exclude=std-store --exclude=./std-store
          chmod +w $out/bin/blood
          autoPatchelf $out/bin/blood
          cp -r --no-preserve=mode $source source
          cd source
          HOME=$NIX_BUILD_TOP BLOOD_CC=clang BLOOD_JOBS=4 BLOOD_TOOLCHAIN=local BLOOD_STD_STORE=0 BLOOD_OBJ_CACHE=0 \
            $out/bin/blood build --std-store $out/bin/std-store
        '';
      };
      # The C code of a package may include only headers in the folders beside the compiler: `include`,
      # `lib/clang` and `lib64/clang`. Nix has the headers of glibc, Clang and Linux in other places.
      cc = pkgs.runCommand "clang-for-blood" { } ''
        mkdir -p $out/bin $out/lib $out/lib64
        printf '#!%s\nexec %s "$@"\n' ${pkgs.runtimeShell} ${pkgs.clang}/bin/clang > $out/bin/clang
        chmod +x $out/bin/clang
        ln -s ${pkgs.glibc.dev}/include $out/include
        ln -s ${pkgs.lib.getLib pkgs.clang.cc}/lib/clang $out/lib/clang
        ln -s ${pkgs.glibc.linuxHeaders}/include $out/lib64/clang
      '';
    in
    {
      packages.x86_64-linux.default = blood;
      devShells.x86_64-linux.default = pkgs.mkShell {
        # Blood would pick the bare Clang, which does not find libgcc on NixOS.
        BLOOD_CC = "${cc}/bin/clang";
        packages = [ blood pkgs.clang pkgs.lld pkgs.git pkgs.curl ];
      };
    };
}
