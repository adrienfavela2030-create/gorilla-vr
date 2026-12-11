# Monkie player model (SHUSH)

Slim green "monkie" (gray face mask, big eyes, gray ears, gray chest patch, no legs), generated from `monkie-slim-ref.jpg`.

![front](monkie_preview_front.svg) ![three-quarter](monkie_preview_34.svg) ![side](monkie_preview_side.svg)

## Source
- **Shape:** Hunyuan3D-2.1 (`tencent/Hunyuan3D-2.1` Hugging Face Space, shape stage `hunyuan3d-dit-v2-1`, 30 steps, octree 256, seed 1234), image-to-3D from the reference.
- **Colors / materials:** The Space's paint (texture) stage exceeds the anonymous ZeroGPU time limit, so materials were made in Blender instead. The reference image's color regions (green / gray / white / black) were projected onto the mesh from the front (with a depth test and left/right symmetry), and the mesh was **cut along the region borders**, which gives clean, smooth edges between flat-color materials.
- **Alternative raw:** `monkie_raw_trellis_textured.glb.b64` is a TRELLIS (`trellis-community/TRELLIS`) textured output for comparison. Its texture has a dark chest, so it was not used.

## Files
| file | what |
|---|---|
| `monkie.gltf` | **Rigged final model** (glTF 2.0 with embedded buffers, text-safe). It loads directly in three.js `GLTFLoader` and Godot 4. |
| `monkie.glb.b64` | The same rigged model as a binary GLB, base64-encoded (the GitHub connector could only push text). Decode it with `base64 -d monkie.glb.b64 > monkie.glb`. |
| `monkie_raw.glb.b64` | Untouched Hunyuan3D-2.1 output (199k tris, no colors), base64-encoded GLB. |
| `monkie_raw_trellis_textured.glb.b64` | TRELLIS textured output, base64-encoded GLB. |
| `monkie_preview_front.svg`, `monkie_preview_34.svg`, `monkie_preview_side.svg` | Preview renders (a JPEG embedded in an SVG). |

## Specs
- **Triangles:** 20,252 total (body 18,236 + eyes 2,016), smooth shaded; 10,572 vertices.
- **Units / scale:** meters. Head top to hip (torso bottom) = **0.75 m**. The hanging hands reach to -0.207 m. The total width with hanging arms is 1.15 m.
- **Origin:** centered on X and Z, at the bottom of the torso (hips) at Y=0.
- **Orientation:** +Y up. The face looks toward **+Z**, the glTF-spec "front" (Blender -Y). If your rig code expects the model to face -Z (the three.js camera forward), rotate it 180 degrees around Y.
- **Revision 2 polish:** big smooth dome eyes (separate `Eye.L` / `Eye.R` meshes, each with an `EyeWhite` sphere and a `Pupil` cap, **parented to the `head` joint**); the sculpted face was smoothed and the gray face mask and chest patch are now smooth analytic shapes with clean edges; arms and shoulders were slimmed (upper arm -27%, forearm -22%, shoulder -15%, hands unchanged); ears are fully gray front and back.
- **Materials:**
  - `Fur`: green #4CD62B, roughness 0.85. **Tint this one for player RGB color** (e.g. `material.color.setRGB(r,g,b)`).
  - `Skin`: gray #9A9A9A, for the face mask, ears and chest.
  - `EyeWhite`: #F4F4F4 (on the `Eye.L` / `Eye.R` meshes).
  - `Pupil`: #080808 (on the `Eye.L` / `Eye.R` meshes).
- **Meshes:** `Monkie` (skinned body, materials `Fur` and `Skin`), `Eye.L` and `Eye.R` (children of the `head` joint).
- **Armature** `MonkieRig` has 14 bones, skinned with automatic (heat) weights, and every vertex is weighted.
  - `root` → `hips` → `spine` → `chest` → `neck` → `head`
  - `chest` → `shoulder.L` → `upper_arm.L` → `forearm.L` → `hand.L`
  - `chest` → `shoulder.R` → `upper_arm.R` → `forearm.R` → `hand.R`
  - `.L` is the character's left (+X).
  - Drive `upper_arm`/`forearm` with two-bone IK to the VR controller, and put the hand target on `hand.*`.
