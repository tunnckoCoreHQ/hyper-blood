# Typed clients

[[pkg/hyper/client/client.blood]] writes a client as source text, with one pure function for each language. A language is listed only when its client was compiled and run against a server.

[[pkg/hyper/client/plan.blood]] decides everything that is not syntax: the names, the order of the arguments, which types are used, and what is optional. A language gives it a style and prints the plan. So a rule for a name is written once.

The kinds of a body and of a reply are enums there, and no language reads a media type. A new kind then stops the compiler in each of the 15 languages, where a text would fall into the last case and print code that is wrong.

The plan also says how a value goes out: once, again for each item, or as one line with commas for a list in a header. The server splits such a line and drops what is empty. So a client refuses an item with a comma, because it would arrive as two, and an item without a character, because it would not arrive.

A field that is not required is optional in the client too, also in a reply. The spec does not say whether the server leaves an unset field out, so a client can't promise that it is there.

The app in `examples/clients` uses every feature of the spec, and `examples/clients/run.sh <language>` is the proof for a language. It generates the client, compiles it with the strict compiler, and runs a program that calls every operation and gets each failure. It needs the toolchain of the language, so CI runs only the tests of the generator.

The file `examples/clients/odd.blood` has an API whose names are words of some language, or names that a client uses itself. No program calls it. Each client holds it, so a name that breaks a language stops the compiler. A new language, or a new helper in a client, is safe only when this API still compiles.
