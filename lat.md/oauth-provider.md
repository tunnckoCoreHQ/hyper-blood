# OAuth provider

The folder `pkg/hyper/oauth/provider` turns an app into an OAuth 2.1 server and an OpenID provider. What it shares with the client is in [[oauth]].

## One grant is one entry

The provider keeps a sign-in of one person at one client as one entry of the store, in [[pkg/hyper/oauth/provider/grants.blood]]. The code, the refresh token and the end of both are states of it.

Each step replaces the entry with `swap`, so of two requests with the same code only one wins. The other one ends the grant. With an entry for each token, a second use of a code could come between the use and the writing of its tokens, and those tokens would live on.

- A refresh token has a half that stays and a half that turns. The first half proves that an old token was real, so a stranger who only knows the id of a grant cannot end it.
- Every access token names its grant in `jti`. The provider looks the grant up, and an API elsewhere trusts the short life of the token.
- When the store loses an entry, tokens end. None comes back to life.

## The app owns the person

The provider has no password and no session of its own. The service `Accounts` in [[pkg/hyper/oauth/provider/accounts.blood]] is the whole border, and [[pkg/hyper/session/session.blood]] answers for the session part of it.

An app writes the sign-in page and the claims, because only the app knows them. It can still write the other functions, for a session that is not ours. The time of the sign-in comes from the record of the session and not from `c.principal`, because a request can bring a token of somebody else beside its cookie.

The forms carry a ticket and the provider looks at the origin, so its paths tell the session plugin that they need no CSRF token. An authorization request may even come from another site with a `POST`.

The consent page has a ticket of its own, which is not the one in the address of the sign-in. Somebody who sends the address to another person knows that ticket, and could answer the page in their name.

## Where a token works

An access token with the scope `openid` for an API does not open the userinfo endpoint. Else each API could read the profile of its callers. A client asks for a second token with the issuer as `resource`.

## Clients that nobody checked

MCP clients register themselves, so anybody can own a client with any name and any address. [[pkg/hyper/oauth/provider/register.blood]] marks them, and the mark takes rights away.

- The consent page says that nobody checked the client, and `trusted` never holds.
- An error that no person has seen stays on a page here. A redirect would let an attacker use the host of the provider to send people to any address.
