// 03_giunto_terminale_clip.scad
// Pezzo C: Terminale irrigidito con clip a C superiore aperta a destra (+X)
// Calibrato per asta laterale da O 7.95 mm
// Quota bocca tasca (-18.0) -> centro clip (+13.0) = 31.0 mm esatti

interasse_y = 32.0;          // deve coincidere con il Pezzo A
diam_tubo = 7.0;             // diametro codoli del Pezzo A (mm)
gioco_fit_tubo = 0.22;       // tolleranza radiale FDM per fori orizzontali (+0.44 sul diametro)
spessore_parete_tasca = 2.8; // spessore parete tasca (mm)
profondita_tasca = 18.0;     // profondita utile esatta della tasca: x in [-18.0, 0.0]
smusso_bocca = 0.8;          // smusso di invito sulla bocca di innesto (mm)
spessore_z = 9.0;            // larghezza/spessore della clip (mm)

// Parametri clip a C per asta da O 7.95 mm
diam_asta_clip = 7.95;       // diametro reale dell'asta (mm)
gioco_clip = 0.15;           // tolleranza snap-fit (mm) -> foro interno O 8.10 mm
spessore_clip = 2.4;         // piu elastica e meno soggetta a crepe rispetto a 3.2 mm
apertura_gola = 6.7;         // bocca laterale (interferenza 1.25 mm vs 7.95 mm)
offset_x_clip = 13.0;        // distanza asse clip dal fondo tasca (x = 0.0)
offset_y_clip = interasse_y + 1.0;

fn_res = 48;
diam_tasca_int = diam_tubo + gioco_fit_tubo * 2;           // 7.44 mm
diam_tasca_ext = diam_tasca_int + spessore_parete_tasca * 2; // 13.04 mm

r_clip_int = (diam_asta_clip + gioco_clip) / 2;            // 4.05 mm
r_clip_ext = r_clip_int + spessore_clip;                   // 6.45 mm

module tasca_piena(y_pos) {
    // Usa x = -17.5 e -0.5 con h=1 per estensione esatta x in [-18.0, 0.0]
    hull() {
        translate([-(profondita_tasca - 0.5), y_pos, 0])
            rotate([0, 90, 0])
                cylinder(h = 1, d = diam_tasca_ext, center = true, $fn = fn_res);
        translate([-0.5, y_pos, 0])
            rotate([0, 90, 0])
                cylinder(h = 1, d = diam_tasca_ext, center = true, $fn = fn_res);
    }
}

module foro_tasca(y_pos) {
    // Foro cieco esatto da x = -19.0 a x = 0.0 (fondo solido garantito dal ponte x in [0, +2.5])
    lung_foro = profondita_tasca + 1.0;
    translate([-(lung_foro / 2), y_pos, 0])
        rotate([0, 90, 0])
            cylinder(h = lung_foro, d = diam_tasca_int, center = true, $fn = fn_res);

    // Smusso di invito sulla bocca sinistra
    translate([-(profondita_tasca - smusso_bocca / 2 + 0.01), y_pos, 0])
        rotate([0, 90, 0])
            cylinder(
                h = smusso_bocca + 0.02,
                d1 = diam_tasca_int + smusso_bocca * 2,
                d2 = diam_tasca_int,
                center = true,
                $fn = fn_res
            );
}

module corpo_pieno() {
    union() {
        tasca_piena(0);
        tasca_piena(interasse_y);

        // Ponte e fazzoletto di irrigidimento (dietro x = 0 garantisce battuta solida da 2.5 mm)
        hull() {
            translate([0, 0, 0])
                rotate([0, 90, 0])
                    cylinder(h = 5.0, d = diam_tasca_ext, center = true, $fn = fn_res);
            translate([0, interasse_y, 0])
                rotate([0, 90, 0])
                    cylinder(h = 5.0, d = diam_tasca_ext, center = true, $fn = fn_res);
            translate([offset_x_clip - r_clip_ext + 1.2, offset_y_clip - 2.0, 0])
                cylinder(h = spessore_z, r = 3.5, center = true, $fn = 24);
        }

        // Nervatura triangolare centrale anti-flessione
        linear_extrude(height = spessore_z * 0.65, center = true)
            polygon(points = [
                [0, 0],
                [0, interasse_y + 1],
                [offset_x_clip - r_clip_int - 0.5, interasse_y - 3],
                [2, 2]
            ]);

        // Anello esterno della clip
        translate([offset_x_clip, offset_y_clip, 0])
            cylinder(h = spessore_z, r = r_clip_ext, center = true, $fn = fn_res);
    }
}

// Sottrazione finale unica: tasche, foro clip, gola e invito a V dopo ogni union/hull
difference() {
    corpo_pieno();

    // Fori tasche liberi da ostruzioni del ponte
    foro_tasca(0);
    foro_tasca(interasse_y);

    // Foro interno passante della clip
    translate([offset_x_clip, offset_y_clip, 0])
        cylinder(h = spessore_z + 4, r = r_clip_int, center = true, $fn = fn_res);

    // Gola di apertura laterale verso +X
    translate([offset_x_clip + r_clip_ext * 0.85, offset_y_clip, 0])
        cube([r_clip_ext * 1.4, apertura_gola, spessore_z + 4], center = true);

    // Invito a V sui labbri della gola per snap-in piu morbido
    translate([offset_x_clip + r_clip_ext + 0.3, offset_y_clip, 0])
        rotate([0, 0, 45])
            cube([7.4, 7.4, spessore_z + 4], center = true);
}
