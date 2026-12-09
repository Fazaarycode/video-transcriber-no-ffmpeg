"""Soundtrack building: macOS `say` voices + procedurally synthesised music/SFX.

Everything here is mono float32 at SAMPLE_RATE. No external audio tools needed.
"""
from __future__ import annotations

import subprocess
import tempfile
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Dict, List

import numpy as np

from .scripts import Line, ShortSpec, Sfx

SAMPLE_RATE = 44_100
SPEECH_RMS_DB = -20.0


# --------------------------------------------------------------------------- timeline


@dataclass(frozen=True)
class Segment:
    start: float
    end: float
    speaker: str
    text: str
    spoken: str
    visual: str


@dataclass(frozen=True)
class SfxCue:
    name: str
    start: float
    end: float


@dataclass
class Timeline:
    audio: np.ndarray
    segments: List[Segment]
    sfx: List[SfxCue]

    @property
    def duration(self) -> float:
        return len(self.audio) / SAMPLE_RATE


def build_timeline(spec: ShortSpec) -> Timeline:
    """Synthesise every line, lay events out in time and mix in music."""
    speech_track: List[tuple] = []  # (start_sample, samples)
    sfx_track: List[tuple] = []
    segments: List[Segment] = []
    cues: List[SfxCue] = []
    t = spec.lead_in

    with tempfile.TemporaryDirectory() as tmp:
        for index, event in enumerate(spec.events):
            t += event.pause_before
            if isinstance(event, Line):
                speaker = spec.speakers[event.speaker]
                clip = _normalise(tts(event.tts_text, speaker.voice, speaker.rate, Path(tmp) / f"{index}.wav"))
                speech_track.append((int(t * SAMPLE_RATE), clip))
                end = t + len(clip) / SAMPLE_RATE
                segments.append(Segment(round(t, 3), round(end, 3), event.speaker, event.text,
                                        event.tts_text, event.visual))
                t = end
            elif isinstance(event, Sfx):
                clip = SFX[event.name](event.duration)
                sfx_track.append((int(t * SAMPLE_RATE), clip))
                cues.append(SfxCue(event.name, round(t, 3), round(t + event.duration, 3)))
                t += event.duration

    total = int((t + spec.tail) * SAMPLE_RATE)
    speech = np.zeros(total, np.float32)
    effects = np.zeros(total, np.float32)
    for start, clip in speech_track:
        speech[start:start + len(clip)] += clip[: total - start]
    for start, clip in sfx_track:
        effects[start:start + len(clip)] += clip[: total - start]

    music = MUSIC[spec.music](total / SAMPLE_RATE)[:total]
    music *= _db(SPEECH_RMS_DB + spec.music_db) / max(_rms(music), 1e-9)
    music *= _ducking(speech, depth_db=-5.0)

    mix = speech + music + effects * _db(-4.0)
    mix = _fade(mix, 0.05, 0.6)
    peak = np.max(np.abs(mix))
    if peak > 0.97:
        mix = np.tanh(mix / peak * 1.4) / np.tanh(1.4) * 0.97  # gentle soft limiter
    return Timeline(mix.astype(np.float32), segments, cues)


def write_wav(path: Path, audio: np.ndarray) -> None:
    pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(SAMPLE_RATE)
        f.writeframes(pcm.tobytes())


# --------------------------------------------------------------------------- speech


def tts(text: str, voice: str, rate: int, out: Path) -> np.ndarray:
    subprocess.run(
        ["say", "-v", voice, "-r", str(rate), "-o", str(out), "--file-format=WAVE",
         f"--data-format=LEI16@{SAMPLE_RATE}", text],
        check=True,
    )
    with wave.open(str(out), "rb") as f:
        pcm = np.frombuffer(f.readframes(f.getnframes()), "<i2").astype(np.float32) / 32768
    return _trim(pcm)


def _trim(x: np.ndarray, threshold: float = 0.006, margin: float = 0.03) -> np.ndarray:
    loud = np.flatnonzero(np.abs(x) > threshold)
    if loud.size == 0:
        return x
    pad = int(margin * SAMPLE_RATE)
    return x[max(0, loud[0] - pad): loud[-1] + pad]


def _normalise(x: np.ndarray) -> np.ndarray:
    return x * (_db(SPEECH_RMS_DB) / max(_rms(x), 1e-9))


# --------------------------------------------------------------------------- dsp helpers


def _db(db: float) -> float:
    return float(10 ** (db / 20))


def _rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(x)))) if x.size else 0.0


def _time(duration: float) -> np.ndarray:
    return np.arange(int(duration * SAMPLE_RATE), dtype=np.float32) / SAMPLE_RATE


def _fade(x: np.ndarray, fade_in: float, fade_out: float) -> np.ndarray:
    x = x.copy()
    n_in, n_out = int(fade_in * SAMPLE_RATE), int(fade_out * SAMPLE_RATE)
    if n_in:
        x[:n_in] *= np.linspace(0, 1, n_in)
    if n_out:
        x[-n_out:] *= np.linspace(1, 0, n_out)
    return x


def _smooth(x: np.ndarray, seconds: float) -> np.ndarray:
    n = max(1, int(seconds * SAMPLE_RATE))
    return np.convolve(x, np.ones(n, np.float32) / n, mode="same")


def _ducking(speech: np.ndarray, depth_db: float) -> np.ndarray:
    """Gain curve that dips the music while someone is talking."""
    active = (_smooth(np.abs(speech), 0.05) > 0.01).astype(np.float32)
    active = np.clip(_smooth(active, 0.4) * 1.5, 0, 1)
    return 1.0 - active * (1.0 - _db(depth_db))


def _midi(note: float) -> float:
    return 440.0 * 2 ** ((note - 69) / 12)


def _place(buffer: np.ndarray, start: float, clip: np.ndarray) -> None:
    i = int(start * SAMPLE_RATE)
    if i >= len(buffer):
        return
    n = min(len(clip), len(buffer) - i)
    buffer[i:i + n] += clip[:n]


def _pluck(freq: float, duration: float, brightness: float = 1.0) -> np.ndarray:
    t = _time(duration)
    out = sum(np.sin(2 * np.pi * freq * h * t) * np.exp(-t * (4 + 3 * h) / brightness) / h for h in range(1, 6))
    return (out * np.minimum(1, t * 400)).astype(np.float32)


def _marimba(freq: float, duration: float) -> np.ndarray:
    t = _time(duration)
    out = np.sin(2 * np.pi * freq * t) * np.exp(-t * 5) + 0.25 * np.sin(2 * np.pi * freq * 4 * t) * np.exp(-t * 22)
    return (out * np.minimum(1, t * 600)).astype(np.float32)


def _noise(duration: float, seed: int) -> np.ndarray:
    return np.random.default_rng(seed).uniform(-1, 1, int(duration * SAMPLE_RATE)).astype(np.float32)


# --------------------------------------------------------------------------- music beds


def music_cartoon(duration: float) -> np.ndarray:
    out = np.zeros(int(duration * SAMPLE_RATE) + SAMPLE_RATE, np.float32)
    eighth = 60 / 150 / 2
    melody = [72, 76, 79, 76, 74, 77, 81, 77, 72, 76, 79, 84, 83, 79, 74, 71]
    bass = [48, 48, 53, 53, 55, 55, 43, 43]
    step = 0
    while step * eighth < duration:
        t0 = step * eighth
        _place(out, t0, _pluck(_midi(melody[step % len(melody)]), 0.35) * 0.5)
        if step % 2 == 0:
            _place(out, t0, _pluck(_midi(bass[(step // 2) % len(bass)]), 0.5, 0.6) * 0.7)
        if step % 4 == 2:  # woodblock on the off-beat
            _place(out, t0, _marimba(1400, 0.08) * 0.3)
        step += 1
    return out


def music_tech(duration: float) -> np.ndarray:
    out = np.zeros(int(duration * SAMPLE_RATE) + SAMPLE_RATE, np.float32)
    sixteenth = 60 / 112 / 4
    roots = [45, 45, 41, 43]  # A, A, F, G
    hat = _noise(0.04, 7)
    hat = (hat - _smooth(hat, 0.0005)) * np.exp(-np.linspace(0, 6, len(hat)))
    step = 0
    while step * sixteenth < duration:
        t0 = step * sixteenth
        root = roots[(step // 32) % len(roots)]
        t = _time(sixteenth * 0.9)
        f = _midi(root)
        saw = sum(np.sin(2 * np.pi * f * h * t) / h for h in range(1, 7)) * np.exp(-t * 9)
        _place(out, t0, saw.astype(np.float32) * (0.6 if step % 4 == 0 else 0.35))
        if step % 2 == 1:
            _place(out, t0, hat.astype(np.float32) * 0.35)
        if step % 32 == 0:  # soft chord stab per bar
            chord = sum(_marimba(_midi(root + 24 + i), 1.6) for i in (0, 3, 7))
            _place(out, t0, chord * 0.15)
        step += 1
    return out


def music_pad(duration: float) -> np.ndarray:
    out = np.zeros(int(duration * SAMPLE_RATE) + SAMPLE_RATE, np.float32)
    chords = [(48, 60, 64, 67), (45, 57, 60, 64), (41, 57, 60, 65), (43, 55, 59, 62)]
    length = 8.0
    i = 0
    while i * length < duration:
        t = _time(length + 3.0)
        env = np.minimum(1, t / 2.5) * np.clip((length + 3.0 - t) / 3.0, 0, 1)
        tone = np.zeros_like(t)
        for note in chords[i % len(chords)]:
            f = _midi(note)
            tone += np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 1.004 * t) \
                + 0.15 * np.sin(2 * np.pi * f * 2 * t)
        _place(out, i * length, (tone * env * 0.12).astype(np.float32))
        if i % 2 == 1:
            _place(out, i * length + 1.0, sfx_bell(3.0) * 0.25)
        i += 1
    return out


def music_marimba(duration: float) -> np.ndarray:
    out = np.zeros(int(duration * SAMPLE_RATE) + SAMPLE_RATE, np.float32)
    eighth = 60 / 100 / 2
    patterns = [[65, 69, 72, 77], [62, 65, 69, 74], [58, 62, 65, 70], [60, 64, 67, 72]]
    step = 0
    while step * eighth < duration:
        bar = patterns[(step // 8) % len(patterns)]
        note = bar[[0, 1, 2, 3, 2, 1, 2, 3][step % 8]]
        _place(out, step * eighth, _marimba(_midi(note), 0.9) * 0.5)
        if step % 8 == 0:
            _place(out, step * eighth, _marimba(_midi(bar[0] - 24), 1.6) * 0.6)
        step += 1
    return out


MUSIC: Dict[str, Callable[[float], np.ndarray]] = {
    "cartoon": music_cartoon,
    "tech": music_tech,
    "pad": music_pad,
    "marimba": music_marimba,
}


# --------------------------------------------------------------------------- sound effects


def sfx_boing(duration: float) -> np.ndarray:
    t = _time(duration)
    freq = 220 + 380 * (1 - np.exp(-t * 6)) + 60 * np.sin(2 * np.pi * 14 * t) * np.exp(-t * 3)
    phase = 2 * np.pi * np.cumsum(freq) / SAMPLE_RATE
    return (np.sin(phase) * np.exp(-t * 4) * np.minimum(1, t * 200) * 0.9).astype(np.float32)


def sfx_splash(duration: float) -> np.ndarray:
    t = _time(duration)
    body = _smooth(_noise(duration, 3), 0.0004) * np.exp(-t * 5) * np.minimum(1, t * 80) * 3.0
    rng = np.random.default_rng(11)
    for _ in range(9):  # droplets
        start = rng.uniform(0.1, duration * 0.8)
        drop = _time(0.06)
        blip = np.sin(2 * np.pi * rng.uniform(900, 2200) * drop * (1 + drop * 8)) * np.exp(-drop * 60)
        _place(body, start, (blip * 0.25).astype(np.float32))
    return body.astype(np.float32)


def sfx_chime(duration: float) -> np.ndarray:
    out = np.zeros(int(duration * SAMPLE_RATE), np.float32)
    _place(out, 0.0, _marimba(_midi(84), duration) * 0.5)
    _place(out, 0.12, _marimba(_midi(91), duration - 0.12) * 0.5)
    return out


def sfx_bell(duration: float) -> np.ndarray:
    t = _time(duration)
    f = _midi(76)
    partials = [(1.0, 1.0, 1.2), (2.76, 0.5, 2.0), (5.4, 0.25, 3.5), (8.93, 0.12, 5.0)]
    out = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) for r, a, d in partials)
    return (out * np.minimum(1, t * 500) * 0.5).astype(np.float32)


def sfx_buzz(duration: float) -> np.ndarray:
    t = _time(duration)
    f = 225 + 12 * np.sin(2 * np.pi * 3 * t)
    phase = 2 * np.pi * np.cumsum(f) / SAMPLE_RATE
    tone = sum(np.sin(phase * h) / h for h in range(1, 9))
    tremolo = 0.7 + 0.3 * np.sin(2 * np.pi * 31 * t)
    env = np.sin(np.pi * np.clip(t / duration, 0, 1)) ** 0.7
    return (tone * tremolo * env * 0.35).astype(np.float32)


SFX: Dict[str, Callable[[float], np.ndarray]] = {
    "boing": sfx_boing,
    "splash": sfx_splash,
    "chime": sfx_chime,
    "bell": sfx_bell,
    "buzz": sfx_buzz,
}
