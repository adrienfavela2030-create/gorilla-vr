class_name MeshFactory
## Smooth spheres and cylinders. Not the faceted look of a low-segment icosahedron.

static func sphere(radius: float, radial: int = 24, rings: int = 16) -> SphereMesh:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = radial
	mesh.rings = rings
	return mesh


static func cylinder(radius: float, height: float, sides: int = 18) -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius * 0.92
	mesh.height = height
	mesh.radial_segments = sides
	mesh.rings = 2
	return mesh


static func mat(color: Color, rough: float = 0.62, metal: float = 0.02) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	m.metallic = metal
	return m


static func concrete() -> StandardMaterial3D:
	var noise := FastNoiseLite.new()
	noise.frequency = 0.08
	noise.fractal_octaves = 4
	var tex := NoiseTexture2D.new()
	tex.width = 256
	tex.height = 256
	tex.noise = noise
	tex.seamless = true
	var m := mat(Color(0.55, 0.54, 0.52), 0.92, 0.04)
	m.albedo_texture = tex
	return m


static func add_mesh(parent: Node3D, mesh: Mesh, material: Material, pos: Vector3, scale := Vector3.ONE) -> MeshInstance3D:
	var inst := MeshInstance3D.new()
	inst.mesh = mesh
	inst.material_override = material
	inst.position = pos
	inst.scale = scale
	inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(inst)
	return inst


static func build_monkie(parent: Node3D, fur: Color) -> Node3D:
	var root := Node3D.new()
	root.name = "Monkie"
	parent.add_child(root)
	var skin := mat(fur, 0.55, 0.0)
	skin.resource_name = "Fur"
	var face := mat(Color(0.72, 0.74, 0.76), 0.7, 0.0)
	face.resource_name = "Skin"
	var eye_w := mat(Color(0.95, 0.96, 0.97), 0.25, 0.0)
	var pupil := mat(Color(0.05, 0.05, 0.05), 0.4, 0.0)
	add_mesh(root, sphere(0.16, 28, 18), skin, Vector3(0, 0.22, 0))
	add_mesh(root, sphere(0.11, 24, 16), face, Vector3(0, 0.2, 0.07), Vector3(1, 0.95, 0.55))
	add_mesh(root, sphere(0.045, 16, 12), face, Vector3(0, 0.15, 0.14))
	for side in [-1.0, 1.0]:
		add_mesh(root, sphere(0.038, 16, 12), eye_w, Vector3(side * 0.05, 0.24, 0.16))
		add_mesh(root, sphere(0.016, 12, 8), pupil, Vector3(side * 0.05, 0.24, 0.19))
		add_mesh(root, sphere(0.03, 14, 10), skin, Vector3(side * 0.15, 0.24, 0), Vector3(0.7, 1.0, 0.45))
	# Slim torso and a gray chest patch. No pecs or abs.
	add_mesh(root, sphere(0.14, 24, 16), skin, Vector3(0, 0.0, 0), Vector3(1.0, 1.15, 0.85))
	add_mesh(root, sphere(0.08, 18, 12), face, Vector3(0, 0.0, 0.08), Vector3(0.9, 1.1, 0.35))
	return root
