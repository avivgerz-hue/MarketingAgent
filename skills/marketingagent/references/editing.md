# Editing a real recording

For footage the user gives you: someone talking to a camera, a podcast, a webinar, a voice note. Two
commands do the work, both local. **The original file is never changed.**

```bash
marketingagent doctor --install-models --speech   # once: the speech model, 210 MB download
```

## 1. Get the words

```bash
marketingagent transcribe talk.mp4 --out talk.json
```

It prints numbered lines with their times, and any voice sounds that have no words (`s1`, `s2`).
English only. It runs at about three times real time on four CPU cores, so an hour of tape takes about
20 minutes.

**Read the whole transcript before you cut.** It is the script of their recording, and it can be wrong:

- A misheard word goes straight into the captions. Fix it by editing that word's `"text"` in `talk.json`
  (find it under `words`). Never "fix" what the person actually said.
- A hesitation is often left out, or written as a small word ("uh" heard as "the" or "Ugh"). Drop it by
  its word number.
- Names and product words are the usual mistakes. Check them with the user.

## 2. Decide the edit

Say what you will remove before you remove it, when the user is there. A dry run shows the script that
would be left:

```bash
marketingagent cut talk.mp4 --transcript talk.json --fillers --drop L4,L7 --dry-run
```

| You want | Flag |
| --- | --- |
| Remove "um", "uh" and wordless voice sounds | `--fillers` |
| Remove lines, words or sounds | `--drop L4,w31-w33,s1` |
| Only the good parts, in your order (a short from a long video) | `--keep L12,L3-L5` |
| Shorter or longer pauses (default 0.5 s, air 0.12 s) | `--max-pause 0.35 --pad 0.08` |

To make shorts from a long recording: read the transcript, pick lines that stand alone (a claim, a
number, a story with its ending), open on the strongest one, and end on a finished sentence. Run one
`cut --keep` per short.

## 3. Finish it

```bash
marketingagent cut talk.mp4 --transcript talk.json --out short.mp4 \
  --fillers --drop L4,L7 --aspect 9:16 --focus 0.35 --punch 1.1 \
  --captions neo-brutalist --title "Dana Reyes|Head of product" --music-mood warm-acoustic
```

- `--aspect 9:16|1:1|16:9` crops to fill. **You choose where it looks:** pull a frame
  (`marketingagent frames talk.mp4 --sheet raw.png`), see where the face is, and give `--focus` from 0
  (left) to 1 (right). `--focus 0.3,L5=0.7` follows a second speaker.
- `--punch 1.05` to `1.3` pushes in on every other piece, which hides jump cuts.
- `--captions <pack>` burns in captions in that style pack's type and colors, the spoken word lit, and
  writes an `.srt` beside the video either way.
- `--title "Name|Role"` puts a name plate in the lower third for the first four seconds.
- `--music file.mp3` or `--music-mood <mood>` puts music under the voice and ducks it.
- Loudness is set to -14 LUFS. `--loudness 0` leaves it alone.

## 4. Look

```bash
marketingagent frames short.mp4 --sheet sheet.png
```

Open it. Check that the face is in the crop in every piece, captions cover nothing that matters, and the
spelling is right. You cannot listen: say so, and ask the user to play the cuts.

## What it cannot do

No face tracking (you set the focus). No speaker labels. No retake detection: read the transcript and
drop the bad take yourself. No color grade, no noise removal. Captions and speech recognition are
English and Latin letters only. For a screen recording use `clip`; for pauses alone, with no speech
model, use `tighten`.
