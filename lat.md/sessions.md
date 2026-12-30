# Sessions and sign-in

The plugins that find out who calls: sessions, passwords, API keys and webhooks. This page gives the reasons that the code cannot say. The pages for users are [[docs/guide/sessions.md]], [[docs/guide/sign-in.md]] and [[docs/guide/webhooks.md]].

## The id is the only secret

A session has a random id of 256 bits and no signature, so the app has no secret to lose. The store holds only the SHA-256 of the id, so a copy of the store signs nobody in.

The CSRF token is an HMAC with the id as the key. It says nothing about the id, and a new id makes a new token.

## The list of the subject decides

A session with a subject is live only while the list of that subject names it. This costs a second read for each request, and it gives two things.

One write ends every session of a subject, also one that a slow request writes again. And when the store loses the list, the sessions end instead of staying out of reach of a sign-out.

## A visitor has another kind of id

Anybody can start a session as a visitor, and the memory store drops entries by kind when it is full. So the id of a visitor starts with `v`, and its key in the store starts with `visitor` and not with `session`.

The mark is in the id because the plugin must know the key before it reads the entry. Nobody gains from changing it: the hash under the other word names no session.

## Changes go over the newest state

The operation runs on a copy, and [[pkg/hyper/session/session.blood]] writes the changed keys over what the store holds then, with a compare and set. A key that the operation read and another request changed is a conflict.

A new id first closes the old one with a compare and set, so no request can write under the old id after that. The state of the session is in `ctx.vars` between the plugin and the operation, because the core knows no plugins.

A sign-in is dropped when the answer is `400` or more. An operation that signs in and then finds a wrong second factor would else let the caller in with its refusal. A sign-out holds also then, because ending a session is the safe side.

The same goes for a value of `set_always`. The OAuth client keeps the new refresh token with it: the provider has given it out, and the old one is used up. An operation that fails for its own reasons must not cost the person the sign-in.

## The cookie is set when the id changes

The server alone counts the idle time, so a normal answer has no `Set-Cookie`. An answer with one is for one person, and the plugin replaces every header that would let a cache keep it.

## Order of the plugins

An auth plugin does not replace a caller that is already known. Tokens and keys go after `Sessions` in `provide`, so they see the request first, and their caller needs no CSRF token.

`Basic` is different: a browser sends the password on its own, as it does with a cookie. So its caller does not turn the CSRF check off.

## Wrong passwords count by name and address

A limit by name alone lets a stranger lock out anybody whose name is known. So [[pkg/hyper/basic/basic.blood]] counts a name together with the address, and an address alone with a looser limit against one caller that tries many names.

An unknown address has no limit of its own, because all callers would share it. Then the name alone counts: a lock by a stranger is better than no limit on guesses.

## The token in a form

A page without scripts sends the CSRF token as a field of its form. The operation does not know that field, and a type with `deny_unknown_fields` would refuse it.

So `Sessions` claims the field with `Ctx.claim_field`, and the form reader leaves it out. A plugin of an app that reads a field, such as a captcha, does the same. A query has no such rule: its names can belong to a plugin or to another parameter, so an unknown one is never refused there.

## Password hashes

The file [[pkg/hyper/password/password.blood]] makes hashes with Argon2id, for an app that keeps users. Before, the docs sent people to a function of `std`, which goes past the layer that `main` chose.

- The costs are the least that OWASP names. More of them would help an attacker who sends many sign-ins more than it hurts one who has the hashes.
- A stored hash can ask only for limited costs, so a broken row does not take the memory of the server.
- `hyper.basic.User.of` keeps SHA-256. Its password is in the configuration and its hash only in memory, and Basic authentication checks it with every request.
