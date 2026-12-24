"""The ids an avatar config may name.

The character library is the source of truth for these ids: they are read from
the library's own tables (HAIR_M / HAIR_F, OUTFIT_M / OUTFIT_F, SHOES, HAIRC,
ACC, LIPS, SHADOW, NAILS, BROWS, BEARD in the editor bundle), so a config means
the same thing in the editor and in the office. If the library adds an id, this
file grows in the same commit, otherwise a save would be refused for an id the
editor offers.

Gender-specific lists are merged into one id space on purpose: the config says
what the hair or the outfit is, and the renderer decides whether that id exists
for the body it is drawing.
"""

from __future__ import annotations

BODY = ("male", "female")
SKIN = ("tone1", "tone2", "tone3", "tone4", "tone5", "tone6")
BUILD = ("slim", "average", "heavy")
HEIGHT = ("short", "average", "tall")

# male: fade, buzz, quiff, curly, undercut, afro, sidepart, longtied
# female: long, highpony, lowpony, topbun, braid, bob, fringe, hijab
HAIR = (
    "fade",
    "buzz",
    "quiff",
    "curly",
    "undercut",
    "afro",
    "sidepart",
    "longtied",
    "long",
    "highpony",
    "lowpony",
    "topbun",
    "braid",
    "bob",
    "fringe",
    "hijab",
)
# black, dark brown (spelled with a space in the library), brown, blonde, auburn, grey
HAIR_COLOR = ("black", "dark brown", "brown", "blonde", "auburn", "grey")

# male: tee, hoodie, varsity, tech | female: top, hoodie, blazer, dress
OUTFIT = ("tee", "hoodie", "varsity", "tech", "top", "blazer", "dress")
SHOES = ("low", "chunky", "boots")

ACCESSORY = (
    "cap",
    "beanie",
    "headphones",
    "glasses",
    "sunglasses",
    "earrings",
    "necklace",
    "watch",
    "bracelet",
    "tote",
    "backpack",
    "scarf",
    "hairclip",
)

LIP = ("natural", "rose", "coral", "wine", "berry", "nude")
SHADOW = ("none", "petal", "mauve", "plum", "sand")
NAILS = ("natural", "blush", "red", "wine", "slate")
BROWS = ("soft", "defined", "thick")
BEARD = ("stubble", "beard")

# Everything a config may name, for the error message the editor shows.
SETS = {
    "body": BODY,
    "skin": SKIN,
    "build": BUILD,
    "height": HEIGHT,
    "hair": HAIR,
    "hairColor": HAIR_COLOR,
    "outfit": OUTFIT,
    "shoes": SHOES,
    "accessories": ACCESSORY,
    "beauty.lip": LIP,
    "beauty.shadow": SHADOW,
    "beauty.nails": NAILS,
    "face.brows": BROWS,
    "face.beard": BEARD,
}
