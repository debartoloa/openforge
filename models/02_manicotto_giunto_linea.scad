// 02_manicotto_giunto_linea.scad
// Pezzo B: Manicotto doppio per unire in linea i due Pezzi A
// Lunghezza totale esatta: 2 * 20.0 + 3.0 = 43.0 mm (x in [-21.5, +21.5])

interasse_y = 32.0;         // deve coincidere con il Pezzo A
diam_tubo = 7.0;            // diametro nominale dei codoli del Pezzo A (mm)
gioco_fit = 0.22;           // tolleranza radiale FDM per fori orizzontali (+0.44 sul diametro)
spessore_parete = 2.8;      // spessore parete del manicotto (mm)
profondita_innesto = 20.0;  // profondita utile di presa per ciascun lato (mm)
spessore_battuta = 3.0;     // battuta interna centrale (mm)
spessore_cartella = 6.0;    // altezza Z della cartella centrale di collegamento (mm)
smusso_bocca = 0.8;         // smusso di invito sulle bocche di innesto (mm)
fn_res = 48;

lung_tot = profondita_innesto * 2 + spessore_battuta; // 43.0 mm esatti
diam_int = diam_tubo + gioco_fit * 2;                 // 7.44 mm
diam_ext = diam_int + spessore_parete * 2;            // 13.04 mm

module manicotto_pieno() {
    // Usa x = +/-(lung_tot/2 - 0.5) con h=1 per lunghezza esatta 43.0 mm
    hull() {
        translate([-(lung_tot / 2 - 0.5), 0, 0])
            rotate([0, 90, 0])
                cylinder(h = 1, d = diam_ext, center = true, $fn = fn_res);
        translate([ (lung_tot / 2 - 0.5), 0, 0])
            rotate([0, 90, 0])
                cylinder(h = 1, d = diam_ext, center = true, $fn = fn_res);
    }
}

module cavita_lato(dir_x) {
    // Foro principale fino al piano di battuta x = +/-(spessore_battuta / 2)
    lung_foro = profondita_innesto + 1.0; // sporge di 1 mm oltre la bocca per taglio netto
    translate([dir_x * (spessore_battuta / 2 + lung_foro / 2), 0, 0])
        rotate([0, 90, 0])
            cylinder(h = lung_foro, d = diam_int, center = true, $fn = fn_res);

    // Smusso di invito sulla bocca esterna
    translate([dir_x * (lung_tot / 2 - smusso_bocca / 2 + 0.01), 0, 0])
        rotate([0, 90, 0])
            cylinder(
                h = smusso_bocca + 0.02,
                d1 = (dir_x < 0) ? diam_int + smusso_bocca * 2 : diam_int,
                d2 = (dir_x < 0) ? diam_int : diam_int + smusso_bocca * 2,
                center = true,
                $fn = fn_res
            );
}

// Sottrazione finale DOPO l'unione: la cartella centrale non ostruisce mai i fori
difference() {
    union() {
        translate([0, 0, 0])           manicotto_pieno();
        translate([0, interasse_y, 0]) manicotto_pieno();

        // Cartella centrale di collegamento e irrigidimento
        translate([0, interasse_y / 2, 0])
            cube([spessore_battuta + 8.0, interasse_y, spessore_cartella], center = true);
    }

    // Cavita sinistre e destre per entrambi i tubolari
    translate([0, 0, 0]) {
        cavita_lato(-1);
        cavita_lato(+1);
    }
    translate([0, interasse_y, 0]) {
        cavita_lato(-1);
        cavita_lato(+1);
    }
}
