# The name in steel and paint: letters that hang from a road. First python3 shapes.py, then, in this folder:
#   blender -b --factory-startup -P logo3d.py -- final.png 2800 256
# assets/ui/brand/logo.webp is the box (226, 306, 2565, 1138) of that picture at 1500 px.
import bpy, json, math, sys
from mathutils import Vector
out,W_,S_=sys.argv[sys.argv.index('--')+1:][:3]
d=json.load(open('shapes.json')); W=d['W']; k=.1
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def P(x,y,z=0): return ((x-W/2)*k, -z*k, -y*k)     # face toward -Y, z is depth out toward the camera
def solid(name,polys,depth,front,bevel,mats,holes_first=False):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='2D'; cu.fill_mode='BOTH'
    for poly in polys:
        s=cu.splines.new('POLY'); s.points.add(len(poly)-1); s.use_cyclic_u=True
        for p,(x,y) in zip(s.points,poly): p.co=((x-W/2)*k,-y*k,0,1)
    cu.extrude=depth/2*k; cu.bevel_depth=bevel*k; cu.bevel_resolution=3; cu.offset=-bevel*k
    o=bpy.data.objects.new(name,cu); sc.collection.objects.link(o)
    o.rotation_euler=(math.pi/2,0,0); o.location=(0,-(front-depth/2-bevel)*k,0)
    for m in mats: cu.materials.append(m)
    return o
def mat(name,build):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree; b=n.nodes.get('Principled BSDF') or n.nodes.new('ShaderNodeBsdfPrincipled'); build(n,b); return m
def painted(n,b,ramp=True):
    # warm white paint on steel: worn along the edges, dust gathered low, brushed by weather
    N,L=n.nodes.new,n.links.new
    geo=N('ShaderNodeNewGeometry'); 
    bev=N('ShaderNodeBevel'); bev.samples=8; bev.inputs['Radius'].default_value=.09
    dot=N('ShaderNodeVectorMath'); dot.operation='DOT_PRODUCT'; L(bev.outputs[0],dot.inputs[0]); L(geo.outputs['True Normal'],dot.inputs[1])
    edge=N('ShaderNodeMapRange'); edge.inputs[1].default_value=.995; edge.inputs[2].default_value=.86; L(dot.outputs['Value'],edge.inputs[0])
    co=N('ShaderNodeTexCoord')
    n1=N('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=1.7; n1.inputs['Detail'].default_value=12; n1.inputs['Roughness'].default_value=.72; L(geo.outputs['Position'],n1.inputs['Vector'])
    n2=N('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=9; n2.inputs['Detail'].default_value=8; L(geo.outputs['Position'],n2.inputs['Vector'])
    # wear = edge * noise + rare chips
    mul=N('ShaderNodeMath'); mul.operation='MULTIPLY'; L(edge.outputs[0],mul.inputs[0])
    r1=N('ShaderNodeMapRange'); r1.inputs[1].default_value=.55; r1.inputs[2].default_value=.62; L(n1.outputs['Fac'],r1.inputs[0]); L(r1.outputs[0],mul.inputs[1])
    chip=N('ShaderNodeMapRange'); chip.inputs[1].default_value=.705; chip.inputs[2].default_value=.72; L(n1.outputs['Fac'],chip.inputs[0])
    wear=N('ShaderNodeMath'); wear.operation='MAXIMUM'; L(mul.outputs[0],wear.inputs[0]); L(chip.outputs[0],wear.inputs[1])
    # grime toward the feet of the letters
    sep=N('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'],sep.inputs[0])
    low=N('ShaderNodeMapRange'); low.inputs[1].default_value=-8.5; low.inputs[2].default_value=-15.2; low.inputs[4].default_value=.16; L(sep.outputs['Z'],low.inputs[0])
    gm=N('ShaderNodeMath'); gm.operation='MULTIPLY'; L(low.outputs[0],gm.inputs[0]); 
    r2=N('ShaderNodeMapRange'); r2.inputs[1].default_value=.3; r2.inputs[2].default_value=.62; L(n1.outputs['Fac'],r2.inputs[0]); L(r2.outputs[0],gm.inputs[1])
    c1=N('ShaderNodeMix'); c1.data_type='RGBA'; c1.inputs['A'].default_value=(.93,.91,.87,1); c1.inputs['B'].default_value=(.30,.215,.15,1); L(gm.outputs[0],c1.inputs['Factor'])
    c2=N('ShaderNodeMix'); c2.data_type='RGBA'; c2.inputs['B'].default_value=(.055,.05,.048,1); L(c1.outputs['Result'],c2.inputs['A']); L(wear.outputs[0],c2.inputs['Factor'])
    def gradient(src):   # the top of a face catches the last sky, its foot the embers
        cr=N('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].position=0; e[0].color=(.68,.215,.05,1); e[1].position=1; e[1].color=(.80,.90,1,1)
        for p,c in ((.24,(.86,.42,.17,1)),(.47,(.98,.76,.52,1)),(.55,(.55,.60,.68,1)),(.78,(.80,.87,.95,1))): q=e.new(p); q.color=c
        # wavering horizon, as if mirrored in paint
        ad=N('ShaderNodeMath'); ad.operation='MULTIPLY_ADD'; L(n1.outputs['Fac'],ad.inputs[0]); ad.inputs[1].default_value=1.3; L(sep.outputs['Z'],ad.inputs[2])
        gr=N('ShaderNodeMapRange'); gr.inputs[1].default_value=-14.0; gr.inputs[2].default_value=.6; L(ad.outputs[0],gr.inputs[0]); L(gr.outputs[0],cr.inputs['Fac'])
        m=N('ShaderNodeMix'); m.data_type='RGBA'; m.blend_type='MULTIPLY'; m.inputs['Factor'].default_value=1; L(src,m.inputs['A']); L(cr.outputs['Color'],m.inputs['B']); return m.outputs['Result']
    sn=N('ShaderNodeSeparateXYZ'); L(geo.outputs['True Normal'],sn.inputs[0])
    side=N('ShaderNodeMapRange'); side.inputs[1].default_value=-.80; side.inputs[2].default_value=-.35; L(sn.outputs['Y'],side.inputs[0])
    c3=N('ShaderNodeMix'); c3.data_type='RGBA'; c3.inputs['B'].default_value=(.34,.35,.38,1); L(gradient(c2.outputs['Result']) if ramp else c2.outputs['Result'],c3.inputs['A']); L(side.outputs[0],c3.inputs['Factor'])
    mx=N('ShaderNodeMath'); mx.operation='MAXIMUM'; L(wear.outputs[0],mx.inputs[0]); L(side.outputs[0],mx.inputs[1])
    L(c3.outputs['Result'],b.inputs['Base Color']); L(mx.outputs[0],b.inputs['Metallic'])
    ro=N('ShaderNodeMapRange'); ro.inputs[3].default_value=.20; ro.inputs[4].default_value=.42; L(n2.outputs['Fac'],ro.inputs[0]); L(ro.outputs[0],b.inputs['Roughness'])
    bp=N('ShaderNodeBump'); bp.inputs['Strength'].default_value=.10; bp.inputs['Distance'].default_value=.05; L(n1.outputs['Fac'],bp.inputs['Height']); L(bev.outputs[0],bp.inputs['Normal']); L(bp.outputs[0],b.inputs['Normal'])
def glow(col,s):
    def f(n,b): b.inputs['Base Color'].default_value=(0,0,0,1); b.inputs['Emission Color'].default_value=(*col,1); b.inputs['Emission Strength'].default_value=s
    return f
paint=mat('paint',painted); plain=mat('plain',lambda n,b: painted(n,b,False)); amber=mat('amber',glow((1,.20,.008),5))
S=d['shapes']
for key in ['P','A1','N','A2']: solid(key,S[key],46,0,1.7,[paint])
solid('road',S['road'],58,9,1.7,[paint])
for i in ('stair1','stair2'): solid(i,S[i],3,-14,.2,[paint])
# lane lights sunk into the face of the road
L,R=-30,W+30; n=9
for i in range(n):
    cx=L+(R-L)*(i+.5)/n
    solid('dash%d'%i,[[(cx-13,8),(cx+14.6,8),(cx+13,12),(cx-14.6,12)]],1,9.6,.12,[amber])
for i,polys in enumerate(d['small']): solid('s%d'%i,polys,20,-2,.7,[plain])
# light: a low sun on the right, the blue evening from the left, lamps of the road
def area(loc,at,size,power,col):
    l=bpy.data.lights.new('a','AREA'); l.energy=power; l.color=col; l.shape='RECTANGLE'; l.size,l.size_y=size
    o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector(at)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
area((40,-10,4),(0,0,-8),(5,18),26000,(1,.42,.11))
area((-40,-12,8),(0,0,-8),(6,22),17000,(.30,.55,1))
area((0,-46,30),(0,0,-6),(70,7),15000,(1,.96,.92))
area((10,-34,-34),(0,0,-10),(60,6),9000,(1,.36,.09))
area((0,20,14),(0,0,-6),(70,6),14000,(1,.55,.22))
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.10,.14,.22,1); w.node_tree.nodes['Background'].inputs[1].default_value=.35
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
co.location=(0,-62,-24); co.rotation_euler=(math.radians(90+13.2),0,0); cam.lens=35; cam.sensor_width=36
w_=int(W_); sc.render.resolution_x=w_; sc.render.resolution_y=int(w_*.5)
sc.render.film_transparent=True; sc.render.engine='CYCLES'; sc.cycles.samples=int(S_); sc.cycles.use_denoising=True
try:
    pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices(); [setattr(x,'use',x.type=='METAL') for x in pr.devices]; sc.cycles.device='GPU'
except Exception as e: print('cpu',e)
sc.view_settings.view_transform='Filmic'; sc.view_settings.look='High Contrast'; sc.view_settings.exposure=-.15
sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'; sc.render.filepath=__import__('os').path.abspath(out)
bpy.ops.render.render(write_still=True)
