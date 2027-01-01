# Passkeys

The folder `pkg/hyper/passkey` signs people in with WebAuthn Level 3, on top of [[sessions]]. This page gives the reasons that the code cannot say. The page for users is [[docs/guide/passkeys.md]].

## A plugin, and not functions

Three interfaces were designed apart from each other: as few entry points as possible, as many cases as possible, and the shortest way for a site with accounts.

- **Functions that an operation calls** cover more cases, such as a second factor or a proof before one dangerous operation. But each app then writes four operations, and can wire them wrong: a name from a request where the session has to say who it is, or a missing check of the origin.
- **The plugin** [[pkg/hyper/passkey/passkey.blood]] owns the routes and the script. An app writes one setting and two buttons, and there is nothing to wire. It is the same shape as the sign-in at a provider in [[oauth]].
- The functions can come later under the plugin, when an app needs one of these cases.

It is a part of `hyper` and no package of its own, because it brings no right and no package that `hyper` does not have.

## The passkeys of the app

The service `Passkeys` is the seam to the database of the app. Each of its functions is one statement, so a transaction is never needed.

- **`record` is one text that only the library reads.** So a new field needs no migration in any app. It also makes `swap` one comparison, which covers the counter and every later field.
- **`add` and `swap` say whether they wrote.** An adapter that reads first and then writes cannot answer that, so its author sees the mistake.
- **`InStore`** stands on [[store]], so it is shared and lasting when the store is.

## The checks

[[pkg/hyper/passkey/ceremony.blood]] and [[pkg/hyper/passkey/cbor.blood]] have the steps of WebAuthn that need no store. So the test vectors of the W3C run against them without an app.

- **The challenge is the secret of a ticket** of [[pkg/hyper/store/ticket.blood]]. It has 32 random bytes in base64url, which is the form that WebAuthn wants. The ticket is used up before the signature is checked, so each try needs a new one.
- **Two kinds of tickets.** Anybody can start a sign-in, and a full store in memory drops entries by kind. So a flood of those does not drop the tickets of people who add a passkey.
- **No name before a sign-in.** The options list no passkeys, so they are the same for everybody and tell nobody who has an account. The price is that only discoverable passkeys work.
- **The id of the person in the device is a hash** of the RP ID and the subject. A subject can be an email address, and WebAuthn §14.6.1 wants such data out of the device.
- **The attestation is skipped and not read.** Nobody asked for it, and a device can send one anyway. Believing a part of it without checking it would be worse than nothing.
- **The header `Origin` stands in for the CSRF token.** The token needs a session, and a visitor has none. A browser sends the header with every `POST`, and a request without it is refused.
- **The person comes from the session** and not from `c.principal`. A program with an API key must not get a passkey, which would outlive the key.

### The counter

A counter that does not grow refuses the sign-in. The standard leaves that to the site, and calls it a sign and no proof of a copy.

Two requests with one number must not both pass, so the new record goes in with a compare and set. The one that comes second reads again and is checked against what the first one wrote. Without a new number nothing is written, and most passkeys that sync have none.

## What proves it

The tests of [[pkg/hyper/passkey/passkey_tests.blood]] run with the software device of [[pkg/hyper/testing/authenticator.blood]], and with the 15 test vectors of the W3C. [[pkg/hyper_awslc/awslc_tests.blood]] runs the vectors with AWS-LC too.

- Five of the vectors are refused, for a reason each: two from a page in a frame, and three with an algorithm that nobody here asks for.
- The script `take.ts` takes the vectors out of the source of the standard.
- The script of the page was tried in Chromium with its virtual device. CI does not run that.
- One test signs in with each algorithm that a passkey can have, also with each `ML-DSA`.
