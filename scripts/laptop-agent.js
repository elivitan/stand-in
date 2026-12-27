// How the laptop reaches the agent: leave the message on its machine and have
// curl hand it over there. The hosted front door talks to it directly.
export const laptopAgent = (platform, machine) => async (mail) => {
  await platform.writeFile(machine, '/home/sprite/inbox.json', JSON.stringify(mail))
  return JSON.parse(await platform.exec(machine, ['curl', '-sf', '--data-binary', '@/home/sprite/inbox.json', 'http://localhost:8080/']))
}
