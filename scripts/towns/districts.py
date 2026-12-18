"""Study areas in atlas metres. These are game coverage polygons, not boundaries.

Use entire building outlines when their representative point is in the window.
Keep adjoining centres disjoint even when their street network is continuous.
"""
import shapely as g

NAMES = ['sestriere', 'borgata', 'pragelato', 'sauze', 'jouvenceaux',
         'sansicario', 'cesana', 'claviere', 'montgenevre']
# Main settled clusters from the 2026 editions. The Pragelato gondola is in
# Pattemouche. Include Plan and the main village across the valley separately.
PATTE = g.box(2040, -4740, 4020, -2680)
PRAG = g.box(3930, -7180, 5560, -4740)
JOUE = g.Polygon([(-3170, -7720), (-2110, -7720), (-1990, -7430), (-1989, -7320),
                  (-2050, -7140), (-1960, -6680), (-3170, -6680)])
STUDY = {
    # The national civic register locates the full hotel row along
    # Via Principi di Piemonte beyond the old edge of the atlas inset.
    'sestriere': g.union_all([g.box(-1160,-665,535,790), g.box(-552,741,-272,1210)]),
    'borgata': g.box(610, -1720, 1680, -695),
    'pragelato': g.union_all([PATTE, PRAG]),
    # Keep the chalets and numbered accesses along Via Richardette together.
    'sauze': g.union_all([g.box(-2110, -8440, -620, -6450),
                          g.box(-620, -7975, 220, -6450)]).difference(JOUE),
    'jouvenceaux': JOUE,
    'sansicario': g.box(-6090, -1400, -4550, 495),
    'cesana': g.box(-7520, -165, -6270, 1760),
    'claviere': g.box(-11075, 1800, -9320, 2835),
    'montgenevre': g.box(-13480, 2480, -11560, 3890),
}
ALL = g.union_all(list(STUDY.values()))
MUNICIPALITIES = {
    '001263': ['sestriere', 'borgata'],
    '001201': ['pragelato'], '001259': ['sauze', 'jouvenceaux'],
    '001074': ['sansicario', 'cesana'], '001087': ['claviere'],
    '001175': ['jouvenceaux', 'sauze'], '001258': ['sestriere'],
    'fr': ['claviere', 'montgenevre'],
}
