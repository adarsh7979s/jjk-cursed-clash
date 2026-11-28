"""
Synthesizes clean, dry, high-impact physical fighting-game SFX (.wav) with
NumPy + SciPy multi-band acoustic modeling.
Contains ZERO musical synth chords/beeps and ZERO fake TTS voices.
Authentic character voice clips are user-supplied in web/assets/audio/voices/.
"""

import json
import os
import wave
import numpy as np
from scipy.signal import butter, sosfilt

OUT_DIR = r"d:\Animations\jjk_game\web\assets\audio"
VOICES_DIR = os.path.join(OUT_DIR, "voices")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(VOICES_DIR, exist_ok=True)
SR = 44100


def _bp(x, lo, hi, order=3):
    nyq = 0.5 * SR
    lo_n = max(1e-4, min(0.98, lo / nyq))
    hi_n = max(lo_n + 1e-4, min(0.99, hi / nyq))
    sos = butter(order, [lo_n, hi_n], btype="band", output="sos")
    return sosfilt(sos, x)


def _lp(x, cutoff, order=3):
    sos = butter(order, max(1e-4, min(0.99, cutoff / (0.5 * SR))), btype="low", output="sos")
    return sosfilt(sos, x)


def _hp(x, cutoff, order=3):
    sos = butter(order, max(1e-4, min(0.99, cutoff / (0.5 * SR))), btype="high", output="sos")
    return sosfilt(sos, x)


def _add_room(x, wet=0.14):
    """Subtle dry stone-courtyard early reflection without resonant ringing."""
    y = x.copy()
    taps = [(0.009, 0.34), (0.017, 0.24), (0.029, 0.16), (0.044, 0.10)]
    for delay_s, amp in taps:
        d = int(delay_s * SR)
        if d < len(y):
            y[d:] += _lp(x[:-d], 2400) * (amp * wet * 1.9)
    return y


def _save_wav(filename, signal, peak=0.92):
    mx = np.max(np.abs(signal))
    if mx > 1e-6:
        signal = signal / mx
    # Soft analog saturation for physical punch weight without harsh clipping
    signal = np.tanh(signal * 1.4) / np.tanh(1.4) * peak
    pcm = np.int16(np.clip(signal, -1.0, 1.0) * 32767)
    path = os.path.join(OUT_DIR, filename)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def _noise(n, seed=42):
    rng = np.random.default_rng(seed)
    return rng.standard_normal(n)


def build_sfx():
    # 1. Light Whoosh (clean aerodynamic fist whip)
    n = int(0.16 * SR)
    t = np.linspace(0, 0.16, n)
    env = np.sin(np.pi * (t / 0.16)) ** 1.5
    nz = _noise(n, 11)
    s1 = _bp(nz, 380, 1200) * (1 - t / 0.16)
    s2 = _bp(nz, 950, 2900) * np.exp(-((t - 0.075) ** 2) / 0.0012)
    _save_wav("sfx_whoosh_light.wav", (s1 * 0.75 + s2 * 1.45) * env, peak=0.78)

    # 2. Heavy Whoosh (deep leg/palm air cleave)
    n = int(0.25 * SR)
    t = np.linspace(0, 0.25, n)
    env = np.sin(np.pi * (t / 0.25)) ** 1.3
    nz = _noise(n, 12)
    low_air = _bp(nz, 180, 680)
    whip = _bp(nz, 800, 2600) * np.exp(-((t - 0.125) ** 2) / 0.0020)
    _save_wav("sfx_whoosh_heavy.wav", (low_air * 1.2 + whip * 1.35) * env, peak=0.84)

    # 3. Real Body Punch Thud (dense leather slap + deep non-musical rib thump)
    n = int(0.22 * SR)
    t = np.linspace(0, 0.22, n)
    # Rapid downward pitch sweep (118Hz -> 30Hz in ~18ms) sounds like a physical thud, not a tone
    f_body = 30.0 + 95.0 * np.exp(-t * 62.0)
    body = np.sin(2 * np.pi * np.cumsum(f_body) / SR) * np.exp(-t * 24.0) * 1.8
    f_sub = 26.0 + 48.0 * np.exp(-t * 42.0)
    sub = np.sin(2 * np.pi * np.cumsum(f_sub) / SR) * np.exp(-t * 16.0) * 1.4
    nz = _noise(n, 21)
    # Tight 8ms knuckle/leather impact click + organic mid crunch
    knuckle = _bp(nz, 750, 3200) * np.exp(-t * 155.0) * 2.1
    flesh_thump = np.tanh(_bp(nz, 140, 520) * np.exp(-t * 52.0) * 5.0) * 1.15
    _save_wav("sfx_hit_punch.wav", _add_room(body + sub + knuckle + flesh_thump, wet=0.14))

    # 4. Heavy Kick Body Slam (deep shin thud + sharp snap)
    n = int(0.32 * SR)
    t = np.linspace(0, 0.32, n)
    f_thump = 25.0 + 115.0 * np.exp(-t * 50.0)
    thump = np.sin(2 * np.pi * np.cumsum(f_thump) / SR) * np.exp(-t * 14.0) * 2.1
    nz = _noise(n, 31)
    crack = _bp(nz, 900, 4200) * np.exp(-t * 110.0) * 2.2
    flesh = np.tanh(_bp(nz, 110, 480) * np.exp(-t * 36.0) * 5.2) * 1.45
    _save_wav("sfx_hit_kick.wav", _add_room(thump + crack + flesh, wet=0.18))

    # 5. Heavy Finisher Impact Boom (concussive chest slam + low air shockwave)
    n = int(0.42 * SR)
    t = np.linspace(0, 0.42, n)
    f_b = 22.0 + 135.0 * np.exp(-t * 42.0)
    boom = np.sin(2 * np.pi * np.cumsum(f_b) / SR) * np.exp(-t * 9.5) * 2.2
    nz = _noise(n, 41)
    snap = _bp(nz, 1100, 4800) * np.exp(-t * 92.0) * 2.1
    rumble = _lp(nz, 220) * np.exp(-t * 8.0) * 1.6
    _save_wav("sfx_hit_heavy.wav", _add_room(boom + snap + rumble, wet=0.22))

    # 6. Critical / Counter Strike Crack (pure kinetic fracture + sub drop, zero musical chime)
    n = int(0.46 * SR)
    t = np.linspace(0, 0.46, n)
    nz = _noise(n, 51)
    # Reverse air suction -> razor crack -> seismic thud
    suck = _bp(nz, 600, 2400) * np.exp(-((t - 0.015) ** 2) / 0.00012) * 1.5
    crack = _bp(nz, 1600, 6400) * np.exp(-((t - 0.032) ** 2) / 0.00015) * 2.8
    sub_drop = np.sin(2 * np.pi * np.cumsum(24 + 190 * np.exp(-t * 34.0)) / SR) * np.exp(-t * 7.5) * 2.4
    grit = _bp(nz, 220, 950) * np.exp(-t * 14.0) * 1.2
    _save_wav("sfx_hit_crit.wav", _add_room(suck + crack + sub_drop + grit, wet=0.24))

    # 7. Block Guard Thud (muffled forearm/uniform block)
    n = int(0.16 * SR)
    t = np.linspace(0, 0.16, n)
    nz = _noise(n, 61)
    thud = np.sin(2 * np.pi * np.cumsum(52 + 95 * np.exp(-t * 75.0)) / SR) * np.exp(-t * 30.0) * 1.4
    muffle = _lp(nz, 620) * np.exp(-t * 60.0) * 1.35
    _save_wav("sfx_block.wav", _add_room(thud + muffle, wet=0.10), peak=0.82)

    # 8. Perfect Parry Deflect (inharmonic kinetic metallic snap, zero musical chord!)
    n = int(0.32 * SR)
    t = np.linspace(0, 0.32, n)
    nz = _noise(n, 71)
    # Rapid non-integer inharmonic partials decayed in <70ms so it sounds like a sharp parry snap
    snap_trans = _hp(nz, 2400) * np.exp(-t * 115.0) * 2.2
    inharm = (
        np.sin(2 * np.pi * 1380 * t) * 0.55
        + np.sin(2 * np.pi * 2190 * t) * 0.42
        + np.sin(2 * np.pi * 3470 * t) * 0.28
    ) * np.exp(-t * 28.0)
    punch_stop = np.sin(2 * np.pi * np.cumsum(45 + 110 * np.exp(-t * 60.0)) / SR) * np.exp(-t * 22.0) * 0.9
    _save_wav("sfx_parry.wav", _add_room(snap_trans + inharm + punch_stop, wet=0.18), peak=0.88)

    # 9. Dodge / Flash Step (crisp air slip)
    n = int(0.20 * SR)
    t = np.linspace(0, 0.20, n)
    nz = _noise(n, 81)
    rush = _bp(nz, 650, 3800) * np.exp(-t * 18.0) * 1.65
    tail = _bp(nz, 240, 720) * np.exp(-t * 22.0) * 0.9
    _save_wav("sfx_dodge.wav", rush + tail, peak=0.76)

    # 10. Infinity Barrier Activation (filtered sub pressure lock + air distortion, zero musical chord)
    n = int(0.55 * SR)
    t = np.linspace(0, 0.55, n)
    nz = _noise(n, 91)
    pressure = np.sin(2 * np.pi * np.cumsum(34 + 62 * np.exp(-t * 8.0)) / SR) * np.sin(np.pi * np.minimum(1, t / 0.08)) * np.exp(-t * 4.2) * 1.6
    air_lock = _bp(nz, 420, 1600) * np.exp(-((t - 0.09) ** 2) / 0.008) * 1.1
    crystal_shimmer = _bp(nz, 2800, 5600) * np.exp(-t * 7.5) * 0.35
    _save_wav("sfx_infinity.wav", _add_room(pressure + air_lock + crystal_shimmer, wet=0.22), peak=0.82)

    # 11. Cursed Technique Lapse: Blue (gravitational implosion + deep vortex roar)
    n = int(0.88 * SR)
    t = np.linspace(0, 0.88, n)
    nz = _noise(n, 101)
    f_suck = 42 + 120 * np.exp(-t * 4.5)
    vortex_sub = np.sin(2 * np.pi * np.cumsum(f_suck) / SR) * np.sin(np.pi * (t / 0.88)) * 1.5
    wind_pull = _bp(nz, 180, 950) * np.exp(-((t - 0.32) ** 2) / 0.08) * 1.55
    crackle = _bp(nz, 1800, 4400) * np.exp(-t * 5.2) * 0.45
    _save_wav("sfx_blue.wav", _add_room(vortex_sub + wind_pull + crackle, wet=0.20), peak=0.88)

    # 12. Cursed Technique Reversal: Red (compression snap + explosive shockwave blast)
    n = int(0.78 * SR)
    t = np.linspace(0, 0.78, n)
    nz = _noise(n, 111)
    pre_snap = _bp(nz, 1200, 3800) * (t < 0.12) * np.exp(-((t - 0.10) ** 2) / 0.0005) * 1.2
    tb = np.maximum(0.0, t - 0.11)
    blast_env = (t >= 0.11) * np.exp(-tb * 5.2)
    blast_sub = np.sin(2 * np.pi * np.cumsum(26 + 185 * np.exp(-tb * 28.0)) / SR) * blast_env * 2.5
    debris = _lp(nz, 1600) * blast_env * 2.1
    _save_wav("sfx_red.wav", _add_room(pre_snap + blast_sub + debris, wet=0.26))

    # 13. Imaginary Technique: Hollow Purple (deep convergence rumble + tearing void wave)
    n = int(1.25 * SR)
    t = np.linspace(0, 1.25, n)
    nz = _noise(n, 121)
    prep_env = (t < 0.48) * (0.2 + 0.8 * (t / 0.48))
    prep_rumble = np.sin(2 * np.pi * np.cumsum(45 + 75 * (t / 0.48)) / SR) * prep_env * 1.1
    prep_air = _bp(nz, 300, 1400) * prep_env * 0.9
    tr = np.maximum(0.0, t - 0.46)
    roar_env = (t >= 0.46) * np.exp(-tr * 2.8)
    roar_bass = np.sin(2 * np.pi * np.cumsum(28 + 210 * np.exp(-tr * 18.0)) / SR) * roar_env * 2.7
    roar_tear = np.tanh(_bp(nz, 140, 2200) * 2.4) * roar_env * 1.85
    _save_wav("sfx_purple.wav", _add_room(prep_rumble + prep_air + roar_bass + roar_tear, wet=0.30))

    # 14. Domain Expansion: Unlimited Void (dimensional drop + crystal space fracture + vacuum wind, ZERO music!)
    n = int(1.65 * SR)
    t = np.linspace(0, 1.65, n)
    nz = _noise(n, 131)
    # Initial hand-sign bass pressure drop
    drop = np.sin(2 * np.pi * np.cumsum(24 + 92 * np.exp(-t * 7.5)) / SR) * np.exp(-t * 2.2) * 2.1
    # Space barrier fracture at t=0.28s
    st = np.maximum(0.0, t - 0.28)
    fracture = (t >= 0.28) * _bp(nz, 1800, 6200) * np.exp(-st * 7.5) * 1.9
    # Low hollow vacuum wind sweep (pure filtered noise, zero musical notes!)
    vacuum = (t >= 0.20) * _bp(nz, 90, 480) * np.sin(np.pi * np.minimum(1, st / 1.35)) * 1.35
    _save_wav("sfx_domain_void.wav", _add_room(drop + fracture + vacuum, wet=0.32), peak=0.90)

    # 15. KO Impact Finish (seismic slow-mo shockwave)
    n = int(0.85 * SR)
    t = np.linspace(0, 0.85, n)
    sub = np.sin(2 * np.pi * np.cumsum(22 + 165 * np.exp(-t * 20.0)) / SR) * np.exp(-t * 3.4) * 2.5
    nz = _bp(_noise(n, 141), 100, 1900) * np.exp(-t * 5.0) * 1.9
    _save_wav("sfx_ko.wav", _add_room(sub + nz, wet=0.32))

    # 16. Countdown Taiko / Round Start Drum (replaces synth 440Hz/C5/C6 beeps!)
    n = int(0.24 * SR)
    t = np.linspace(0, 0.24, n)
    nz = _noise(n, 151)
    tick_drum = np.sin(2 * np.pi * np.cumsum(52 + 88 * np.exp(-t * 38.0)) / SR) * np.exp(-t * 14.0) * 1.6
    tick_skin = _bp(nz, 280, 1400) * np.exp(-t * 48.0) * 1.1
    _save_wav("sfx_countdown_tick.wav", _add_room(tick_drum + tick_skin, wet=0.16), peak=0.80)

    n = int(0.55 * SR)
    t = np.linspace(0, 0.55, n)
    nz = _noise(n, 152)
    go_drum = np.sin(2 * np.pi * np.cumsum(38 + 145 * np.exp(-t * 26.0)) / SR) * np.exp(-t * 6.5) * 2.1
    go_crack = _bp(nz, 420, 2600) * np.exp(-t * 42.0) * 1.7
    _save_wav("sfx_countdown_go.wav", _add_room(go_drum + go_crack, wet=0.24), peak=0.90)


def setup_authentic_voices_dir():
    # Remove any old synthetic TTS voice_*.mp3 files so NO fake voices play
    removed = 0
    for f in os.listdir(OUT_DIR):
        if f.startswith("voice_") and f.endswith(".mp3"):
            os.remove(os.path.join(OUT_DIR, f))
            removed += 1

    manifest_path = os.path.join(VOICES_DIR, "manifest.json")
    if not os.path.exists(manifest_path):
        with open(manifest_path, "w", encoding="utf-8") as fp:
            json.dump({"files": {}}, fp, indent=2)

    readme_path = os.path.join(VOICES_DIR, "README.txt")
    with open(readme_path, "w", encoding="utf-8") as fp:
        fp.write(
            "AUTHENTIC GOJO SATORU VOICE SLOTS (English / Japanese Original Clips)\n"
            "=====================================================================\n\n"
            "Option A (Recommended - instant in browser):\n"
            "  Open the game -> click [VOICES] in the top bar -> choose your .mp3/.wav\n"
            "  audio files for each signature moment. Chrome saves them automatically.\n\n"
            "Option B (Folder drop-in):\n"
            "  Place your clips in this folder and list them in manifest.json -> 'files':\n"
            "    - infinity : Infinity activation\n"
            "    - blue     : Cursed Technique Lapse: Blue\n"
            "    - red      : Cursed Technique Reversal: Red\n"
            "    - purple   : Imaginary Technique: Hollow Purple\n"
            "    - domain   : Domain Expansion: Unlimited Void\n"
            "    - victory  : Victory finisher quote\n"
        )
    print(f"Removed {removed} synthetic TTS files; authentic voice folder ready at {VOICES_DIR}")


if __name__ == "__main__":
    build_sfx()
    setup_authentic_voices_dir()
    files = sorted(f for f in os.listdir(OUT_DIR) if f.endswith(".wav"))
    print(f"Built {len(files)} pure physical SFX WAVs in {OUT_DIR}:")
    for f in files:
        print(" ", f, os.path.getsize(os.path.join(OUT_DIR, f)))
