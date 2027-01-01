# Third-party notices

The license of this repo is in [LICENSE](LICENSE). It builds on three other projects, all under the MIT License.

- **Hyper**, https://github.com/pontusab/hyper: the behavior, and parts of the tests, follow it. Copyright (c) 2026 Midday Labs AB
- **Blood**, https://github.com/anomalyco/blood: the file `pkg/hyper/unaudited/taken.blood` is copied from its package `tls`. Copyright (c) 2026 Anomaly
- **blood-nix**, https://github.com/grisetio/blood-nix: the way that `flake.nix` patches Blood and seals its standard library again. Copyright (c) 2026 grisetio

The test vectors in `pkg/hyper/passkey/testdata/w3c.json` are from [Web Authentication Level 3](https://www.w3.org/TR/webauthn-3/), Copyright (c) 2026 World Wide Web Consortium, under the [W3C Software and Document License](https://www.w3.org/copyright/software-license-2023/).

## MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
