"""Minimal pure-Python AVI (RIFF) muxer: Motion-JPEG video + 16-bit PCM mono audio.

AVFoundation cannot write AVI, so this writes the container by hand:

    RIFF 'AVI '
      LIST 'hdrl'  avih, LIST 'strl' (video strh/strf), LIST 'strl' (audio strh/strf)
      LIST 'movi'  00dc <jpeg> 01wb <pcm> 00dc <jpeg> 01wb <pcm> ...
      idx1         one index entry per chunk
"""
from __future__ import annotations

import struct
from pathlib import Path
from typing import BinaryIO, List, Tuple

AVIF_HASINDEX = 0x10
AVIF_ISINTERLEAVED = 0x100
AVIIF_KEYFRAME = 0x10


def _chunk(fourcc: bytes, payload: bytes) -> bytes:
    pad = b"\0" if len(payload) % 2 else b""
    return fourcc + struct.pack("<I", len(payload)) + payload + pad


def _list(kind: bytes, payload: bytes) -> bytes:
    return b"LIST" + struct.pack("<I", len(payload) + 4) + kind + payload


class AviWriter:
    def __init__(self, path: Path, width: int, height: int, fps: int, frame_count: int,
                 sample_rate: int, total_samples: int) -> None:
        self._file: BinaryIO = open(path, "wb")
        self._index: List[Tuple[bytes, int, int, int]] = []
        block_align = 2  # mono, 16-bit
        buffer_size = width * height * 3

        avih = struct.pack("<10I4I", round(1_000_000 / fps), 0, 0, AVIF_HASINDEX | AVIF_ISINTERLEAVED,
                           frame_count, 0, 2, buffer_size, width, height, 0, 0, 0, 0)
        video_strh = struct.pack("<4s4sIHHIIIIIIII4h", b"vids", b"MJPG", 0, 0, 0, 0, 1, fps, 0,
                                 frame_count, buffer_size, 0xFFFFFFFF, 0, 0, 0, width, height)
        video_strf = struct.pack("<IiiHH4sIiiII", 40, width, height, 1, 24, b"MJPG", buffer_size, 0, 0, 0, 0)
        audio_strh = struct.pack("<4s4sIHHIIIIIIII4h", b"auds", b"\0\0\0\0", 0, 0, 0, 0, block_align,
                                 sample_rate * block_align, 0, total_samples, 65536, 0xFFFFFFFF,
                                 block_align, 0, 0, 0, 0)
        audio_strf = struct.pack("<HHIIHHH", 1, 1, sample_rate, sample_rate * block_align, block_align, 16, 0)

        hdrl = _list(b"hdrl",
                     _chunk(b"avih", avih)
                     + _list(b"strl", _chunk(b"strh", video_strh) + _chunk(b"strf", video_strf))
                     + _list(b"strl", _chunk(b"strh", audio_strh) + _chunk(b"strf", audio_strf)))

        self._file.write(b"RIFF\0\0\0\0AVI ")
        self._file.write(hdrl)
        self._movi_size_pos = self._file.tell() + 4
        self._file.write(b"LIST\0\0\0\0movi")
        self._movi_start = self._file.tell() - 4  # idx1 offsets are relative to the 'movi' fourcc

    def _write(self, fourcc: bytes, payload: bytes, flags: int) -> None:
        self._index.append((fourcc, flags, self._file.tell() - self._movi_start, len(payload)))
        self._file.write(_chunk(fourcc, payload))

    def add_frame(self, jpeg: bytes, pcm: bytes) -> None:
        self._write(b"00dc", jpeg, AVIIF_KEYFRAME)
        if pcm:
            self._write(b"01wb", pcm, AVIIF_KEYFRAME)

    def close(self) -> None:
        movi_end = self._file.tell()
        idx = b"".join(struct.pack("<4sIII", *entry) for entry in self._index)
        self._file.write(_chunk(b"idx1", idx))
        end = self._file.tell()
        self._file.seek(self._movi_size_pos)
        self._file.write(struct.pack("<I", movi_end - self._movi_size_pos - 4))
        self._file.seek(4)
        self._file.write(struct.pack("<I", end - 8))
        self._file.close()
