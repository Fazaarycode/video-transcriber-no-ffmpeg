"""Content for the synthetic shorts: who speaks, what they say and when.

Every `Line.text` is the *reference transcript* (written form, as a good STT
engine with punctuation/formatting would return it). When the text-to-speech
engine needs a different spelling to pronounce something naturally, the exact
words fed to TTS are given in `Line.spoken` (e.g. "1973" vs "nineteen
seventy-three"). Both are exported, so either can be used as ground truth.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, Optional, Tuple, Union


@dataclass(frozen=True)
class Speaker:
    display: str  # name shown on screen and in transcripts
    voice: str  # macOS `say -v` voice
    rate: int  # words per minute


@dataclass(frozen=True)
class Line:
    speaker: str
    text: str
    spoken: Optional[str] = None
    pause_before: float = 0.4
    visual: str = ""  # cue consumed by the scene renderer

    @property
    def tts_text(self) -> str:
        return self.spoken or self.text


@dataclass(frozen=True)
class Sfx:
    name: str
    duration: float
    pause_before: float = 0.0


Event = Union[Line, Sfx]


@dataclass(frozen=True)
class ShortSpec:
    slug: str
    title: str
    category: str
    talk_density: str
    description: str
    scene: str
    music: str
    music_db: float  # music loudness relative to speech, in dB
    speakers: Dict[str, Speaker]
    events: Tuple[Event, ...]
    formats: Tuple[str, ...]
    lead_in: float = 0.5
    tail: float = 1.0
    tags: Tuple[str, ...] = field(default_factory=tuple)


CARTOON = ShortSpec(
    slug="01-cartoon-pond-jump",
    title="Mochi & Bolt: The Pond",
    category="cartoon",
    talk_density="low",
    description="Two cartoon characters, three short lines, loud bouncy music and sound effects.",
    scene="cartoon",
    music="cartoon",
    music_db=-10.0,
    speakers={
        "bolt": Speaker("Bolt (frog)", "Junior", 190),
        "mochi": Speaker("Mochi (cat)", "Kathy", 185),
    },
    events=(
        Line("bolt", "Hey Mochi! Want to jump in the pond?", pause_before=0.0),
        Sfx("boing", 0.6, pause_before=0.3),
        Line("mochi", "No way! Cats do not swim!", pause_before=0.2),
        Sfx("splash", 0.9, pause_before=0.3),
        Line("bolt", "Ha! More pond for me!", pause_before=0.1),
    ),
    formats=("mp4", "mov", "avi"),
    lead_in=0.4,
    tail=0.9,
    tags=("multi-speaker", "character-voices", "sfx", "loud-music"),
)

TECH = ShortSpec(
    slug="02-tech-semantic-search",
    title="How Semantic Search Works",
    category="tech",
    talk_density="high",
    description="Fast single narrator, dense technical vocabulary and acronyms, almost no pauses.",
    scene="tech",
    music="tech",
    music_db=-17.0,
    speakers={"host": Speaker("Host", "Samantha", 205)},
    events=(
        Sfx("chime", 0.7),
        Line("host", "Ever wondered how semantic search actually works? Let's break it down in under a minute.",
             pause_before=0.1, visual="hook"),
        Line("host", "First, every sentence in your transcript gets turned into an embedding, which is just a long "
                     "list of numbers, often 768 dimensions or more.",
             spoken="First, every sentence in your transcript gets turned into an embedding, which is just a long "
                    "list of numbers, often seven hundred sixty-eight dimensions or more.",
             pause_before=0.25, visual="embed"),
        Line("host", "Sentences with similar meaning end up close together in that vector space.",
             pause_before=0.2, visual="space"),
        Line("host", "When you type a query, like how do I reset my password, the query gets embedded with the "
                     "same model.", pause_before=0.25, visual="query"),
        Line("host", "Then we compare it against every stored vector using cosine similarity, which measures the "
                     "angle between two vectors.", pause_before=0.2, visual="cosine"),
        Line("host", "A score near one means very similar. A score near zero means unrelated.",
             pause_before=0.2, visual="score"),
        Line("host", "For a few thousand segments, a brute-force scan in memory is totally fine.",
             pause_before=0.25, visual="scale-small"),
        Line("host", "At millions of rows, you'd reach for an index like HNSW, or an extension like pgvector in "
                     "PostgreSQL.",
             spoken="At millions of rows, you'd reach for an index like H N S W, or an extension like P G vector "
                    "in Postgres Q L.",
             pause_before=0.2, visual="scale-big"),
        Line("host", "The best part? Searching for car repair can match a sentence about fixing your vehicle, even "
                     "with zero shared keywords.", pause_before=0.3, visual="payoff"),
        Line("host", "Follow for more quick tech breakdowns.", pause_before=0.3, visual="cta"),
    ),
    formats=("mp4", "mov", "avi"),
    lead_in=0.3,
    tail=1.2,
    tags=("single-speaker", "fast-speech", "jargon", "acronyms", "numbers"),
)

RELIGION = ShortSpec(
    slug="03-religion-gratitude-reflection",
    title="A Moment of Gratitude",
    category="religion",
    talk_density="low",
    description="Slow, calm interfaith reflection with scripture quotes, long silences and ambient pad music.",
    scene="religion",
    music="pad",
    music_db=-12.0,
    speakers={"narrator": Speaker("Narrator", "Daniel", 135)},
    events=(
        Sfx("bell", 3.0),
        Line("narrator", "Take a breath. Be still for a moment.", pause_before=0.5),
        Line("narrator", "Across many faiths, people have found peace in the same simple practice: gratitude.",
             pause_before=3.5),
        Line("narrator", "In the Psalms we read: The Lord is my shepherd; I shall not want.",
             pause_before=4.5, visual="Psalm 23:1"),
        Line("narrator", "The Quran teaches: If you are grateful, I will surely increase you.",
             pause_before=4.5, visual="Quran 14:7"),
        Line("narrator", "And the Dhammapada reminds us: Hatred is never appeased by hatred in this world. "
                         "By non-hatred alone is hatred appeased.",
             pause_before=4.5, visual="Dhammapada, verse 5"),
        Line("narrator", "Whatever you believe, today is a gift.", pause_before=4.5),
        Line("narrator", "Name one thing you are thankful for, and carry it with you.", pause_before=3.5),
        Line("narrator", "Peace be with you.", pause_before=4.0),
    ),
    formats=("mp4", "mov", "3gp"),
    lead_in=0.0,
    tail=5.5,
    tags=("single-speaker", "slow-speech", "long-silences", "scripture-quotes", "ambient-music"),
)

INFORMATIVE = ShortSpec(
    slug="04-informative-waggle-dance",
    title="The Waggle Dance",
    category="informative",
    talk_density="medium-high",
    description="Explainer with two speakers (Australian and Indian English voices), dates, numbers and names.",
    scene="informative",
    music="marimba",
    music_db=-19.0,
    speakers={
        "narrator": Speaker("Narrator", "Karen", 180),
        "expert": Speaker("Dr. Priya Nair · Entomologist (fictional)", "Tara", 172),
    },
    events=(
        Sfx("buzz", 1.4),
        Line("narrator", "Did you know honeybees can give each other directions? They do it with a dance.",
             pause_before=0.2, visual="intro"),
        Line("narrator", "Inside the hive, a forager who has found a great patch of flowers comes home and performs "
                         "what scientists call the waggle dance.", pause_before=0.6, visual="dance"),
        Line("expert", "I'm Dr. Priya Nair, and I study bee behavior. The dance is basically a map. The bee runs in "
                       "a straight line while shaking her body, then loops back around and repeats, tracing a "
                       "figure eight.",
             spoken="I'm Doctor Priya Nair, and I study bee behavior. The dance is basically a map. The bee runs "
                    "in a straight line while shaking her body, then loops back around and repeats, tracing a "
                    "figure eight.",
             pause_before=0.8, visual="figure8"),
        Line("narrator", "So how does a little wiggle turn into a map?", pause_before=0.8, visual="question"),
        Line("expert", "Two pieces of information. First, the angle. The direction of the waggle run, compared to "
                       "straight up on the honeycomb, matches the direction of the food compared to the sun.",
             pause_before=0.8, visual="angle"),
        Line("expert", "Second, the duration. The longer the waggle lasts, the farther away the food is. Roughly, "
                       "one second of waggling means about one kilometer of flying.",
             pause_before=0.7, visual="distance"),
        Line("narrator", "And if the flowers are really close to the hive?", pause_before=0.8, visual="question"),
        Line("expert", "Then she does a simpler round dance, which basically says: there's food nearby, go look "
                       "around.", pause_before=0.8, visual="round"),
        Line("narrator", "This code was cracked by the Austrian scientist Karl von Frisch, who shared the Nobel "
                         "Prize in 1973 for his work on bee communication.",
             spoken="This code was cracked by the Austrian scientist Karl von Frisch, who shared the Nobel "
                    "Prize in nineteen seventy-three for his work on bee communication.",
             pause_before=0.8, visual="nobel"),
        Line("expert", "What amazes me is that the bees adjust for the sun moving across the sky. Even hours "
                       "later, their directions still point to the right place.", pause_before=0.8, visual="sun"),
        Line("narrator", "A single colony can have tens of thousands of bees, and the dance helps them work "
                         "together to find food efficiently.", pause_before=0.8, visual="colony"),
        Line("narrator", "So next time you see a bee, remember: she might be on her way to deliver directions. "
                         "Thanks for watching!", pause_before=0.6, visual="outro"),
    ),
    formats=("mp4", "mov", "3gp"),
    lead_in=0.2,
    tail=2.0,
    tags=("multi-speaker", "accents", "names", "dates", "numbers"),
)

ALL_SHORTS: Tuple[ShortSpec, ...] = (CARTOON, TECH, RELIGION, INFORMATIVE)
