#!/usr/bin/env python3
"""Encode the PAS scene exports and regenerate their in-game cue boundaries."""

import argparse
import json
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]
STORY = ROOT / 'packages/content/src/data/story.json'
CUES = ROOT / 'packages/ui/src/vn/sceneVideoCues.json'
DEST = ROOT / 'apps/web/public/scenes'
FPS = 30


def encode(pas, crf):
    story = {scene['id']: scene for scene in json.loads(STORY.read_text())}
    timings = {}
    DEST.mkdir(parents=True, exist_ok=True)

    for source in sorted((pas / 'output/scenes').glob('*.mp4')):
        ident = source.stem
        edits = pas / 'assets/scenes' / ident / 'clips.txt'
        parts = edits.read_text().splitlines()
        expected = [f"file 'l{i}-clip.mov'" for i in range(1, len(story[ident]['lines']) + 1)]
        if parts[::2] != expected or len(parts) != 2 * len(expected):
            raise ValueError(f'{edits} does not match the order of the story lines')

        frames = 0
        boundaries = [0]
        for duration in parts[1::2]:
            length = float(duration.removeprefix('duration '))
            frames += round(length * FPS)
            boundaries.append(round(frames / FPS, 6))
        timings[ident] = boundaries
        print(ident, flush=True)
        output = DEST / source.name
        temporary = output.with_suffix('.part.mp4')
        # Read the original voice track before the PAS soundtrack and ambience were mixed in.
        # AI Tower plays its own scene music and applies its music volume independently.
        keyframes = ['-force_key_frames', ','.join(map(str, boundaries[1:-1]))] if len(boundaries) > 2 else []
        subprocess.run([
            'ffmpeg', '-nostdin', '-v', 'error', '-y', '-threads', '4', '-i', str(source),
            '-f', 'concat', '-safe', '0', '-threads', '4', '-i', str(edits),
            '-map', '0:v:0', '-map', '1:a:0', '-filter_threads', '2', '-vf', 'scale=1280:720',
            '-c:v', 'libx264', '-threads', '4', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
            '-preset', 'medium', '-crf', str(crf), *keyframes,
            '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', str(temporary),
        ], check=True)
        temporary.replace(output)

    if not timings:
        raise ValueError(f'No scene exports found in {pas / "output/scenes"}')
    CUES.write_text(json.dumps(timings, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pas', type=Path)
    parser.add_argument('--crf', type=int, default=23)
    args = parser.parse_args()
    encode(args.pas.resolve(), args.crf)
