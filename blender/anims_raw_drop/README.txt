Optional Custom Animation Drop Folder (`blender/anims_raw_drop/`)
====================================================================

Drop any extra `.fbx` or `.bvh` motion capture files here (e.g. from Motifect
Martial Arts Motion Pack, Mixamo Without Skin 30 FPS, Rokoko, or Sketchfab),
then re-run:

  & "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --python "d:\Animations\jjk_game\blender\retarget_staging_anims.py"

Every valid `.fbx` / `.bvh` in this folder is automatically retargeted onto the
canonical 52-bone humanoid rig, trimmed to 3-5 frames before lead-limb acceleration,
and bundled into `web/assets/anims_staging/test_fighter_clips.glb` (exposed in
`?animLab=1` automatically).
