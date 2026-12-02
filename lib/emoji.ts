// Chat apps (Teams, Skype and look-alikes) put an emoji on the clipboard as its name in brackets, e.g. "(cat)" or "(warm heart)",
// so pasting into a text field gives the words instead of the picture. These are turned back into the emoji.

const RAW: Record<string, string> = {
  // faces
  smile: "😊", smiley: "😃", grin: "😁", grinning: "😀", laugh: "😆", laughing: "😆", lol: "😂", joy: "😂", wink: "😉", blush: "😊", "heart eyes": "😍",
  "smiling face with hearts": "🥰", "warm heart": "🥰", kiss: "😘", cool: "😎", sunglasses: "😎", thinking: "🤔", hmm: "🤔",
  sweat: "😅", "sweat smile": "😅", sad: "😢", cry: "😭", crying: "😭", angry: "😠", rage: "😡", shocked: "😮", surprised: "😮", wow: "😮", worried: "😟",
  sleepy: "😴", tired: "😫", facepalm: "🤦", shrug: "🤷", nerd: "🤓", "hugging face": "🤗", hug: "🤗", sick: "🤒", "face with tears of joy": "😂",
  // hands & gestures
  "thumbs up": "👍", thumbsup: "👍", "thumbs down": "👎", thumbsdown: "👎", "ok hand": "👌", clap: "👏", applause: "👏",
  pray: "🙏", wave: "👋", muscle: "💪", fist: "✊", victory: "✌️", "point right": "👉", "point up": "👆",
  handshake: "🤝", "raised hands": "🙌", "raised hand": "✋",
  // symbols
  heart: "❤️", "red heart": "❤️", "broken heart": "💔", "blue heart": "💙", "green heart": "💚", "yellow heart": "💛", "purple heart": "💜",
  "cross mark": "❌", crossmark: "❌", "check mark": "✔️", checkmark: "✔️", "heavy check mark": "✔️", "white check mark": "✅", "check mark button": "✅", tick: "✅",
  warning: "⚠️", "exclamation mark": "❗", exclamation: "❗", "question mark": "❓", question: "❓", "red circle": "🔴", "green circle": "🟢", "yellow circle": "🟡", "blue circle": "🔵",
  star: "⭐", sparkles: "✨", fire: "🔥", boom: "💥", "100": "💯", idea: "💡", bulb: "💡", "light bulb": "💡", zzz: "💤",
  // objects
  pushmemo: "📝", pencil: "✏️", calendar: "📅", clock: "🕐", alarm: "⏰", bell: "🔔", megaphone: "📣", loudspeaker: "📢",
  folder: "📁", paperclip: "📎", lock: "🔒", unlock: "🔓", gear: "⚙️", wrench: "🔧", hammer: "🔨", magnifier: "🔍", search: "🔍",
  mail: "📧", email: "📧", phone: "📞", computer: "💻", laptop: "💻", chart: "📊", "bar chart": "📊", "chart increasing": "📈", "chart decreasing": "📉", money: "💰", coin: "🪙",
  trophy: "🏆", medal: "🏅", gift: "🎁", party: "🎉", tada: "🎉", confetti: "🎊", balloon: "🎈", rocket: "🚀", flag: "🚩", "chequered flag": "🏁", target: "🎯", bug: "🐛",
  // animals & nature
  cat: "🐱", "cat face": "🐱", dog: "🐶", "dog face": "🐶", mouse: "🐭", rabbit: "🐰", bear: "🐻", panda: "🐼", tiger: "🐯", lion: "🦁", monkey: "🐵", chicken: "🐔", duck: "🦆", fish: "🐟",
  turtle: "🐢", snake: "🐍", butterfly: "🦋", flower: "🌸", rose: "🌹", sun: "☀️", moon: "🌙", cloud: "☁️", rain: "🌧️", rainbow: "🌈", tree: "🌳", leaf: "🍃",
  // food & misc
  coffee: "☕", tea: "🍵", beer: "🍺", pizza: "🍕", cake: "🍰", rice: "🍚", eyes: "👀", eye: "👁️", brain: "🧠", skull: "💀", ghost: "👻", poop: "💩", robot: "🤖", alien: "👽",
  car: "🚗", bus: "🚌", train: "🚆", airplane: "✈️", house: "🏠", building: "🏢",
};

const norm = (s: string) => s.toLowerCase().replace(/[\s_\-]+/g, "");
const MAP = new Map<string, string>(Object.entries(RAW).map(([k, v]) => [norm(k), v]));

/** Replace "(cat)", "(warm heart)", "(cross mark)" ... with the emoji. Brackets that are not a known name (Thai text, "(รายงาน)", "(a)") stay as they are. */
export function emojify(text: string): string {
  return text.replace(/\(([A-Za-z][A-Za-z0-9 _-]{1,40})\)/g, (whole, name: string) => MAP.get(norm(name)) ?? whole);
}
