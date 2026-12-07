// ============================================================
//  ROAD TO NATIONALS: THIS IS THE FILE YOU EDIT
// ============================================================
//  To give someone a state: add a line to CLAIMS below, like
//      "Texas": ["Grandpa Joe"],
//  More than one person on the same state? Put them all in the brackets:
//      "Texas": ["Grandpa Joe", "Aunt Sue", "Mike"],
//  Each name counts as one donation of that state's amount.
//  Save (commit) on GitHub and the map updates within a few minutes.
//  To remove someone, delete their name (or the whole line).
//  Spell the state name exactly as it appears in AMOUNTS.
// ============================================================

window.FUNDRAISER = {
  athlete: "Daphne",

  // How people pay. Fill in whichever you use and leave the rest "".
  venmo: "",          // Venmo username without the @, e.g. "Jane-Smith-12"
  paypal: "",         // paypal.me name, e.g. "janesmith" for paypal.me/janesmith
  zelle: "",          // phone or email shown as text for Zelle
  contactEmail: "",   // where "Claim this state" emails go so you can add them below

  // Fundraising goal shown on the progress bar. 1275 = every state once.
  goal: 1275,

  // Who has which state. "State name": ["Name", "Another name", ...]
  CLAIMS: {
    "Arizona": ["Chris"],
    "Illinois": ["Chris"],
    "Pennsylvania": ["Chris"],
    "New Jersey": ["Chris"],
    "Louisiana": ["Gigi"],
    "Maine": ["Aunt Bethie"],
    "New Hampshire": ["Aunt Bethie"],
    "Vermont": ["Aunt Bethie"],
    "Massachusetts": ["Aunt Bethie"],
    "Rhode Island": ["Aunt Bethie"],
    "Connecticut": ["Aunt Bethie"],
    "Florida": ["Deena", "Juju"],
    "New York": ["Rachel G", "Lauren"],
    "Missouri": ["Rachel G"],
    "Kentucky": ["Bruce"],
    "California": ["Sara"],
    "North Carolina": ["Ashley & Steven"],
    "Minnesota": ["Ashley & Steven"],
  },

  // Dollar amount for each state (from the paper map).
  AMOUNTS: {
    "Alabama": 22, "Alaska": 49, "Arizona": 48, "Arkansas": 25, "California": 31,
    "Colorado": 38, "Connecticut": 3, "Delaware": 13, "Florida": 27, "Georgia": 4,
    "Hawaii": 50, "Idaho": 43, "Illinois": 21, "Indiana": 19, "Iowa": 29,
    "Kansas": 34, "Kentucky": 15, "Louisiana": 18, "Maine": 23, "Maryland": 7,
    "Massachusetts": 6, "Michigan": 26, "Minnesota": 32, "Mississippi": 20, "Missouri": 24,
    "Montana": 41, "Nebraska": 37, "Nevada": 36, "New Hampshire": 9, "New Jersey": 1,
    "New Mexico": 47, "New York": 11, "North Carolina": 12, "North Dakota": 39, "Ohio": 17,
    "Oklahoma": 46, "Oregon": 33, "Pennsylvania": 2, "Rhode Island": 5, "South Carolina": 8,
    "South Dakota": 40, "Tennessee": 16, "Texas": 28, "Utah": 45, "Vermont": 14,
    "Virginia": 10, "Washington": 42, "West Virginia": 35, "Wisconsin": 30, "Wyoming": 44,
  },
};
