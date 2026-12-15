# Run in a cache directory containing the two Geofabrik .osm.pbf files.
import osmium as o, json, glob
data={}
for f in sorted(glob.glob('*.osm.pbf')):
    print('Reading',f,flush=True)
    filt=o.filter.KeyFilter('building','amenity','aerialway','piste:type','landuse','natural','highway','boundary','tourism','route','place')
    for item in o.FileProcessor(f).with_locations().with_filter(filt):
        if item.is_relation():
            if item.tags.get('route')=='piste':data['r'+str(item.id)]=[dict(item.tags),[m.ref for m in item.members if m.type=='w']]
            continue
        try:
            p=item.location if item.is_node() else item.nodes[0].location
            if not (6.63<p.lon<7 and 44.84<p.lat<45.065): continue
            if item.is_node() and not any(key in item.tags for key in ('amenity','aerialway','tourism','place')):continue
            data[('n' if item.is_node() else 'w')+str(item.id)]=[dict(item.tags),[(p.lon,p.lat)] if item.is_node() else [(n.lon,n.lat) for n in item.nodes]]
        except o.InvalidLocationError:continue
json.dump(data,open('area.json','w'))
