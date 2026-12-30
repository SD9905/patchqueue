import json, os, subprocess, textwrap

WORKDIR = "/workspace/beyondtomorrow-summit/video-build"
os.makedirs(WORKDIR, exist_ok=True)

SEGMENTS = [
    ("01_intro", "Meet PatchQueue, a zero-cost, browser-only dependency blast-radius and minimal upgrade desk built for BeyondTomorrow Summit."),
    ("02_problem", "When developers run a lockfile or SBOM scan, they get flooded with dozens of undifferentiated alerts without knowing which ones are actively exploited or what to upgrade first."),
    ("03_triage", "PatchQueue parses package-lock JSON, package JSON, and CycloneDX SBOMs locally in your browser. Nothing leaves your machine. It queries live OSV dot dev, FIRST EPSS exploit probabilities, and a bundled CISA KEV catalog."),
    ("04_breakdown", "In this Payments API sample, PatchQueue scans 17 packages, finds 70 real advisories, and ranks them zero to one hundred. Clicking the top finding reveals a transparent five-factor breakdown: CVSS, ninety percent EPSS, active CISA KEV status, blast radius, and fixability."),
    ("05_graph", "Next, the interactive Blast-Radius Graph maps every path from your root application through direct dependencies to vulnerable transitive packages. Clicking any node shows its advisories and the exact direct upgrade that clears it."),
    ("06_plan", "Finally, the Minimal Upgrade Plan runs a greedy weighted set-cover optimizer. Instead of chasing seventy alerts, just five direct upgrades eliminate one hundred percent of fixable risk, with a burn-down curve, one-shot install command, and Markdown PR checklist export."),
    ("07_sbom_edge", "PatchQueue also handles multi-ecosystem CycloneDX SBOMs across Maven, Python, and npm, catching Log4Shell as a known ransomware KEV. And when given malformed JSON, strict validation reports exact error codes without crashing."),
    ("08_outro", "Built on shadcn-admin and React Flow with eleven passing unit tests, zero backend servers, and zero API keys. PatchQueue turns alert fatigue into five clear upgrades."),
]

VOICE = "en-US-AriaNeural"
GAP = 0.45
meta = []
cursor = 0.4

for key, text in SEGMENTS:
    mp3 = os.path.join(WORKDIR, f"{key}.mp3")
    subprocess.run(
        ["edge-tts", "--voice", VOICE, "--rate=+12%", "--text", text, "--write-media", mp3],
        check=True
    )
    dur = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", mp3
    ]).decode().strip())
    meta.append({"key": key, "text": text, "mp3": mp3, "start": cursor, "end": cursor + dur, "duration": dur})
    cursor += dur + GAP

total_dur = cursor + 0.8
with open(os.path.join(WORKDIR, "segments.json"), "w") as f:
    json.dump({"totalDuration": total_dur, "segments": meta}, f, indent=2)

# Build combined stereo audio track using ffmpeg adelay + amix
inputs = []
filters = []
for i, m in enumerate(meta):
    inputs += ["-i", m["mp3"]]
    ms = int(round(m["start"] * 1000))
    filters.append(f"[{i}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,adelay={ms}|{ms}[a{i}]")
mix_in = "".join(f"[a{i}]" for i in range(len(meta)))
filters.append(f"{mix_in}amix=inputs={len(meta)}:duration=longest:normalize=0,apad=whole_dur={total_dur:.2f}[aout]")

subprocess.run([
    "ffmpeg", "-y", *inputs,
    "-filter_complex", ";".join(filters),
    "-map", "[aout]", "-ac", "2", "-ar", "44100", "-c:a", "aac", "-b:a", "192k",
    os.path.join(WORKDIR, "narration.m4a")
], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

# Build ASS subtitle file (clean single backslash-N line breaks, never double)
def fmt_ass_time(sec):
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = sec % 60
    return f"{h}:{m:02d}:{s:05.2f}"

ass_lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1280",
    "PlayResY: 720",
    "WrapStyle: 2",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Default,DejaVu Sans,26,&H00FFFFFF,&H000000FF,&H00000000,&H96020617,0,0,0,0,100,100,0,0,3,2,0,2,48,48,26,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
]

for m in meta:
    # Split long narration into ~10-word readable caption chunks synced proportionally
    words = m["text"].split()
    chunks = []
    cur = []
    for w in words:
        cur.append(w)
        if len(" ".join(cur)) >= 68:
            chunks.append(" ".join(cur))
            cur = []
    if cur:
        chunks.append(" ".join(cur))
    total_chars = sum(len(c) for c in chunks) or 1
    t = m["start"]
    for c in chunks:
        frac = len(c) / total_chars
        c_end = min(m["end"], t + m["duration"] * frac)
        wrapped = textwrap.wrap(c, width=48)
        line = chr(92) + "N"
        txt = line.join(wrapped[:2])
        ass_lines.append(f"Dialogue: 0,{fmt_ass_time(t)},{fmt_ass_time(c_end)},Default,,0,0,0,,{txt}")
        t = c_end

ass_path = os.path.join(WORKDIR, "captions.ass")
with open(ass_path, "w", encoding="utf-8") as f:
    f.write("\n".join(ass_lines) + "\n")

print(f"Audio + ASS ready. Total duration: {total_dur:.2f}s")
