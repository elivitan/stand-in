# Stand-in

An out-of-office reply that knows the answers.

When you go away, each person who might look for you gets a temporary copy of
your agent. The copy holds only what you packed for that person. It is destroyed
on a set date, and you get a debrief of who asked what.

Work in progress. What runs today, on real Sprites:

- `owner/` is the agent I talk to. It keeps notes and suggests what to leave for
  whom. It has no way to approve anything.
- `src/desk.js` is where I approve, note by note, the exact words that get packed.
- `src/doorman.js` makes a sealed copy per guest, carries their questions and
  destroys it. No model in it.
- `copy/answer.js` is all a copy can do: answer from its bag.

- `src/signin.js` and `src/web.js` are the front door. Guests sign in by email
  through WorkOS, then talk to their copy. The owner's page, `/home`, is behind the
  same sign-in.

Not built yet: hosting it, the voice, the looks.

    npm test
