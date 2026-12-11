# Monkie

Rigged player mesh. `monkie.glb` is the binary the Quest build loads. `monkie.gltf` is the same model.

The face looks down +Z. The Godot player turns it 180 degrees around Y so it faces the headset. Fur is the color that follows the 1–9 RGB sliders. Skin, EyeWhite, and Pupil stay put. Eye.L and Eye.R hang off the head bone.

Bones: `root`, `hips`, `spine`, `chest`, `neck`, `head`, and `shoulder`, `upper_arm`, `forearm`, `hand` for `.L` and `.R`. Arm IK drives `upper_arm` and `forearm` toward the hand controllers. A rip scales that bone to 0 at the joint.
