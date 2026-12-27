# Stand-in

An out-of-office reply that knows the answers.

An out-of-office reply says I'm away and leaves you stuck. My agent knows where
the spare key is, but I'm not going to let everyone who emails me talk to the
thing that knows everything about me.

So when I go away, my agent stays home. Each person who might look for me gets
their own temporary copy. It knows only the notes I ticked for that person, it
can't do anything except answer, and it is destroyed when I'm back. Then my
agent tells me, out loud, who came by and what they still need.

Try it: https://standin-door-camnn.sprites.app. There is a copy at
[/dare](https://standin-door-camnn.sprites.app/dare) for you to attack.

## How it works

Everything runs on Fly.io Sprites. There are four kinds of machine:

| Machine | What it does | What it can reach |
| - | - | - |
| Agent (`owner/`) | Keeps my notes, suggests who should get what, speaks | Gemini and Deepgram, through connectors |
| Front door (`src/`, `page/`) | Signs people in, holds my approvals, makes and destroys copies. No model in it | The Sprites API and WorkOS |
| Template (`copy/`) | The answering program and nothing personal | Never talks to anyone |
| Copies | One per guest, made from the template, plus that guest's bag | Its model, through a connector |

1. I tell my agent things, and who may come looking for me.
2. It suggests a bag of notes for each guest, and asks about what's missing.
3. I tick the notes. The front door packs the exact words I saw. Change a note
   afterwards and the approval is void.
4. A guest signs in with a code sent to their email. The front door forks the
   template, checks on the copy itself that it is sealed, and only then hands
   over the bag.
5. I come home. The copies are destroyed first. Then I get the debrief.

I chose copies over one agent with good manners because a prompt can be talked
round. A copy can't tell you what isn't on it.

What the agent can't do matters as much. It has no tool to approve, pack or
send. What guests write only ever reaches my agent's model with no tools
attached. The front door's key only fits machines named `standin-copy-*`, and it
can't change a copy's network rules. The API keys for Gemini and Deepgram are
held by the connectors and are on none of these machines.

## What it doesn't do

- **The seal has one opening.** A copy has to reach its model, so someone who
  took a copy over could send that guest's own notes to the model. The gateway
  also has a feedback form that goes to Fly.io.
- **My agent picks badly sometimes.** It once forgot that the person watering
  the plants needs the key. That's why the page also shows what it left out.
- **The secret check is a few patterns.** It catches passwords, keys and card
  numbers written the usual ways. "The code is 4471" gets past it. Read before
  you tick.
- **A guest can pass on what they were told.** So could a neighbour.
- **An idle copy can outlive its time by up to an hour.** It stops answering on
  time, but the front door sleeps and wakes hourly to clean up.
- **One owner.** This is a personal agent, not a service.
- I run it on Gemini's free tier, so everything in the demo is made up.

## Run your own

You need a Fly.io organization, `fly` signed in, Node 22 or later, a WorkOS
client id with Magic Auth on, and Gemini and Deepgram connectors that allow
machines whose names start with `standin`. There is nothing to install.

    npm test

    MODEL_URL=... VOICE_URL=... node scripts/build.js <org> owner standin-owner
    MODEL_URL=... node scripts/build.js <org> template standin-copy-template
    node scripts/build-door.js <org> standin-door settings.json
    node scripts/give-key.js <org> standin-door
    fly sprites grants create door-to-agent -o <org> --source standin-door --target standin-owner/agent

The two addresses are connector addresses as seen from inside a Sprite, like
`http://sprite.internal/v1/gateway/gemini/<id>/v1beta/models/<model>:generateContent`
and `http://sprite.internal/v1/gateway/deepgram/<id>`. The template build prints
the checkpoint id that goes in `settings.json`:

    {
      "base": "https://<your door>.sprites.app",
      "owner": "Alex", "ownerEmail": "you@example.com", "zone": "Europe/London",
      "template": "standin-copy-template", "checkpoint": "sealed-...",
      "clientId": "client_...",
      "agentUrl": "http://agent--standin-owner.sprite.internal/"
    }

`node scripts/rehearse.js <org> <agent> <template> <checkpoint>` plays a whole
trip on real machines with made-up guests.
