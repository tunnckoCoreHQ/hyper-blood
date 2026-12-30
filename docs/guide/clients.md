---
description: A client for your API in the language of its caller, from the same definition as the server
---

# Typed clients

`hyper.client.generate` writes a client for your API as source files. It reads the spec, so the client has the same types, checks and failures as the server.

```rust
for file in hyper.client.generate(Books.spec(), "typescript")? {
    std.sys.write_text(file.path, file.text)?
}
```

The third argument is `hyper.client.Options { package: "books", base_url: "https://api.example.com" }`. Without a `package`, the title of the API names the file.

| Language | Name | Needs |
| --- | --- | --- |
| TypeScript | `typescript` | `fetch`: a browser, Node, Bun or Deno |
| Python | `python` | Python 3.12 and its standard library |
| Go | `go` | Go 1.24 and its standard library |
| Rust | `rust` | The crates `serde`, `serde_json`, `http` and `ureq` |
| Blood | `blood` | The package `http` of Blood |
| Ruby | `ruby` | Ruby 3.4 and its standard library |
| PHP | `php` | PHP 8.4 with `curl` |
| C# | `csharp` | .NET 10 and its standard library |
| Java | `java` | Java 21 and Jackson |
| Kotlin | `kotlin` | The JVM and `kotlinx-serialization-json` |
| Swift | `swift` | Swift 5.10 and Foundation, on Linux |
| Dart | `dart` | Dart 3.11 and `package:http` |
| Elixir | `elixir` | Elixir 1.18 and its standard library |
| C | `c` | C11 with libcurl and yyjson |
| curl | `curl` | Bash and `curl` |

## What every client has

- **Types.** There is a type for each struct and enum. An integer of 64 bits keeps every digit.
- **Operations.** There is one method for each operation, grouped by API, with your doc comments.
- **Optional values.** A field or an argument with a default can be left out, and then the server fills it in.
- **Failures.** Each failure has a type or a value of its own, with its `status`, `code`, `message`, `fix` and `issues`. A failure that the spec does not name still has its status and its code.
- **Credentials.** A client sends a bearer token, a name and password, an API key or cookies. Outside Rust, Blood, C and curl you can give it a function when they change.
- **Your own transport.** You can replace the function that sends the request, for tests or for retries.

Operations with `hidden: true` stay out of every client, with the types that only they use.

A client does not follow a redirect, so your credentials never reach another host. A path parameter that is empty, `.` or `..` is refused before anything is sent, because a URL drops those and would reach another operation.

A list in a query or a form has its name again for each item. A list in a header is one line with commas, so an item that is empty or has a comma is refused as well. An empty list sends nothing.

## TypeScript

```ts
import { Client, BookMissingError } from "./books.ts"

const api = new Client({ baseUrl: "http://localhost:8080", auth: { bearer: token }, timeout: 5_000 })

try {
  const book = await api.books.get({ id: 7n })
} catch (error) {
  if (error instanceof BookMissingError) console.log(error.message)
}
```

A 64-bit integer is a `bigint`. To read one that a `number` can't hold, the runtime needs `JSON.parse` with source text, which Node 22 and Bun have. An older runtime throws instead of rounding the number.

A browser sends its own cookies and ignores the ones you set.

## Python

```python
import books

api = books.Client("http://localhost:8080", auth=books.Auth(bearer=token), timeout=5)

try:
    book = api.books.get(7)
except books.BookMissingError as error:
    print(error.message)
```

The types pass `mypy --strict`. The client blocks while it waits. An answer that does not match the spec is an `ApiError` with the code `invalid_response`.

## Go

```go
api := books.New(books.Options{BaseURL: "http://localhost:8080", Auth: books.Auth{Bearer: token}})

book, err := api.Books.Get(ctx, 7)
if errors.Is(err, books.ErrBookMissing) {
	fmt.Println(err)
}
```

An optional field is a pointer, and `books.Ptr(5)` makes one. An enum with fields is a struct with one pointer for each variant, and exactly one of them is set. Options that can be left out are one struct, which may be `nil`.

The context ends a request early. `Options.HTTP` takes an `*http.Client` of your own, and then its rule for redirects holds.

## Rust

```rust
let api = Client::new("http://localhost:8080", Auth { bearer: Some(token), ..Auth::default() });

match api.books().get(7) {
    Ok(book) => println!("{}", book.title),
    Err(error) if error.code() == Some(&Code::BookMissing) => println!("{error}"),
    Err(error) => return Err(error),
}
```

The client blocks while it waits. Implement `Transport` to send the requests with another library, or `Ureq::new(timeout)` to change the time limit.

## Blood

```rust
let api = books.Client { base_url: "http://localhost:8080", auth: books.Auth { bearer: .Some(token) } }

match try api.books_get(7) {
    .Ok(book) => std.sys.Stdio.eprintln(book.title),
    .Err(error) => if error is .BookMissing { problem } { std.sys.Stdio.eprintln(problem.message) },
}
```

The requests go through the `http.Client` that your program provides, so a test provides `http.Client.Stub`. That layer refuses `http://` and private addresses until you allow them. A client that calls out also needs a layer for TLS, such as [`hyper_awslc.Live`](cryptography.md), or `tls.Disabled` for `http://` alone. Your workspace has to grant what `http` needs, and `blood pkg lock` names each grant.

## Ruby

```ruby
require_relative "books"

api = Books::Client.new("http://localhost:8080", auth: Books::Auth.new(bearer: token), timeout: 5)

begin
  book = api.books.get(7)
rescue Books::BookMissingError => e
  puts e.message
end
```

A struct is a `Data` class, so `book.with(title: "Dune")` makes a changed copy. The comments have the types for YARD.

## PHP

```php
$api = new Books\Client('http://localhost:8080', new Books\Auth(bearer: $token), timeout: 5);

try {
    $book = $api->books->get(7);
} catch (Books\BookMissingException $error) {
    echo $error->getMessage();
}
```

The property `name` of an exception holds the code of the failure, because `code` is a number in PHP. An unsigned integer of 64 bits that PHP can't hold is a string of digits, and you may pass one. In a field that takes any JSON, such an integer is a string when it is read, and it is sent back as a string.

## C#

```csharp
var api = new Client(new ClientOptions { BaseUrl = "http://localhost:8080", Auth = new Auth { Bearer = token } });

try
{
    var book = await api.Books.GetAsync(7);
}
catch (BookMissingException error)
{
    Console.WriteLine(error.Message);
}
```

Every method takes a `CancellationToken`. `ClientOptions.Http` takes an `HttpClient` of your own, and then its rules for redirects and cookies hold.

## Java

```java
var api = new Books("http://localhost:8080", Books.Auth.bearer(token));

try {
    var book = api.books().get(BigInteger.valueOf(7));
} catch (Books.BookMissingException error) {
    System.out.println(error.getMessage());
}
```

Every type is inside the class of the API. A field that can be left out is `null`, and `withTitle("Dune")` makes a changed copy. An unsigned integer of 64 bits is a `BigInteger`. A second constructor takes a `Supplier<Auth>`, the time limit and a `Transport`.

## Kotlin

```kotlin
val api = Client("http://localhost:8080") { Auth(bearer = token) }

try {
    val book = api.books.get(7u)
} catch (error: BookMissingException) {
    println(error.message)
}
```

The file needs the Kotlin plugin for serialization. It is for the JVM, because it sends with `java.net.http`. The client blocks while it waits.

## Swift

```swift
let api = Client(baseURL: "http://localhost:8080") { Auth(bearer: token) }

do {
    let book = try await api.books.get(id: 7)
} catch let error as APIError where error.code == .bookMissing {
    print(error.message)
}
```

## Dart

```dart
final api = Client('http://localhost:8080', auth: () => Auth(bearer: token));

try {
  final book = await api.books.get_(BigInt.from(7));
} on BookMissingException catch (error) {
  print(error.message);
}
```

An unsigned integer of 64 bits is a `BigInt`. A name that is a word of Dart ends with `_`.

## Elixir

```elixir
api = %Books.Client{base_url: "http://localhost:8080", auth: %Books.Auth{bearer: token}}

case Books.BooksApi.get(api, 7) do
  {:ok, book} -> book.title
  {:error, %Books.Error{code: :book_missing} = error} -> error.message
end
```

The client sends with `:httpc`, which has no `QUERY` method. For an operation with that method, give the client a `:transport` of your own.

## curl

```sh
export BOOKS_BASE_URL=http://localhost:8080 BOOKS_BEARER=$TOKEN

bash books.sh help
bash books.sh books_get 7
bash books.sh books_list --read true
bash books.sh books_add '{"title":"Dune"}'
```

The script prints the answer of the server. A failure goes to stderr with its code, and the exit status is 22. The credentials come from the environment, and the script keeps them out of the list of processes.

## C

```c
books_client client = {.base_url = "http://localhost:8080", .auth = {.bearer = token}};
books_arena *arena = books_arena_new();
books_error error;
books_book book;

if (books_books_get(&client, arena, 7, &book, &error) == BOOKS_OK) {
    puts(book.title);
} else if (error.code == BOOKS_ERROR_BOOK_MISSING) {
    puts(error.message);
}
books_arena_free(arena);
```

There is a header and a source file, for a program that links libcurl and yyjson. The arena holds every reply and every error, and one call frees them all. A value that can be left out is behind a pointer, and `NULL` leaves it out. A field for any JSON is its text. A string with a zero byte in a reply is refused, because text in C ends there. Call `curl_global_init` before you start threads.
