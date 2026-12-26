# Stand-in

An out-of-office reply that knows the answers.

When you go away, each person who might look for you gets a temporary copy of
your agent. The copy holds only what you packed for that person. It is destroyed
on a set date, and you get a debrief of who asked what.

Work in progress. So far: packing a bag (`src/bag.js`) and the doorman
(`src/doorman.js`), tested against a fake platform. Nothing talks to Fly.io yet.

    npm test
