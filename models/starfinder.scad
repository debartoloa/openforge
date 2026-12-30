// =========================================================
// STARFINDER - GUSCIO RASPBERRY PI 2B / B+ CON TORRETTA CAM
// 4 pezzi separati: Base PCB, Coperchio Base, Torretta, Coperchio Torretta
// Clip a scatto a filo interno + quote fori verificate su PCB reale
// Unità: millimetri (mm)
// =========================================================

/* [Modalità di Visualizzazione / Export] */
// Opzioni:
// "assieme"            -> tutti i 4 pezzi montati
// "esploso"            -> vista esplosa per controllo incastri
// "stampa"             -> tutti i 4 pezzi sdraiati su Z=0 pronti per lo slicer
// "base"               -> solo Base PCB Raspberry
// "coperchio"          -> solo Coperchio Base (capovolto per stampa)
// "torretta"           -> solo Torretta (su un fianco per clip robuste)
// "coperchio_torretta" -> solo Coperchio Torretta (piatto su Z=0)
modalita = "esploso";

/* [Dimensioni Principali Scatola (mm)] */
lungh_ext          = 91.0; // Asse X (interno 87 mm per PCB 85 mm)
largh_ext          = 62.0; // Asse Y (interno 58 mm per PCB 56 mm)
alt_base           = 24.0; // Altezza corpo base
raggio_angoli      = 5.0;  // Raggio spigoli esterni
spessore_parete    = 2.0;  // Spessore pareti e fondo base
spessore_coperchio = 2.0;  // Spessore coperchio base

/* [Supporto PCB Raspberry Pi 2B / B+ (85 x 56 mm)] */
alt_standoff  = 2.0;   // Altezza colonnine interne sotto il PCB
spessore_pcb  = 1.6;   // Spessore scheda PCB
pcb_x_min     = -42.5; // Bordo sinistro PCB (centrato in X)
pcb_y_min     = -28.0; // Bordo inferiore PCB lato Micro-USB (centrato in Y)

/* [Tolleranze Incastro (Lip & Groove)] */
tolleranza = 0.25;
alt_labbro = 1.5;

/* [Quote Fori Porte - Verificate su RPi 2B / B+] */
// Quota Z base porte = fondo + standoff + PCB - 0.4 mm gioco
quota_z_porte = spessore_parete + alt_standoff + spessore_pcb - 0.4;

// Lato X+ (LAN + 4 USB)
lan_larg  = 16.5;
lan_alt   = 14.5;
lan_y     = pcb_y_min + 10.25; // -17.75 mm

usb_larg  = 15.2;
usb_alt   = 16.5;
usb1_y    = pcb_y_min + 29.0;  // +1.00 mm
usb2_y    = pcb_y_min + 47.0;  // +19.00 mm

// Lato Y- (Micro-USB alimentazione)
pwr_x     = pcb_x_min + 10.6;  // -31.90 mm
pwr_larg  = 12.0;              // Spazio comodo per spina Micro-USB
pwr_alt   = 7.5;

/* [Torretta Fotocamera (mm)] */
cam_x_pos            = -6.0;
cam_y_pos            = 0.0;
cam_larg             = 29.0; // Larghezza esterna (Y)
cam_prof             = 24.0; // Profondità corpo torretta (X)
cam_alt              = 29.0; // Altezza totale
spessore_tetto_piano = 8.0;  // Tratto piano superiore
altezza_retro        = 14.0; // Altezza parete verticale posteriore
cam_parete           = 2.2;  // Spessore pareti torretta
cam_piastra_sp       = 3.0;  // Spessore piastrina frontale
cam_rot_z            = 180;  // 180 = lente opposta a LAN/USB

/* [Clip di Fissaggio Torretta su Coperchio] */
clip_larg    = 8.0;  // Larghezza linguetta lungo X
clip_rientro = 1.0;  // Rientro dal bordo esterno torretta
clip_dente   = 1.2;  // Sporgenza dentino di aggancio verso l'esterno
clip_gioco_z = 0.25; // Gioco verticale sotto il coperchio

/* [Foro Obiettivo e Battuta Coperchio Torretta] */
diam_foro_lente = 14.5;
battuta_prof    = 2.0; // Profondità incastro interno del coperchio torretta

$fn = 48;

// =========================================================
// UTILITÀ: PARALLELEPIPEDO ARROTONDATO
// =========================================================
module box_arrotondato(x, y, z, r) {
    hull() {
        for (px = [-x/2 + r, x/2 - r])
            for (py = [-y/2 + r, y/2 - r])
                translate([px, py, 0])
                    cylinder(h = z, r = r);
    }
}

// =========================================================
// 1. BASE PCB RASPBERRY
// =========================================================
module base_pcb_raspberry() {
    union() {
        difference() {
            box_arrotondato(lungh_ext, largh_ext, alt_base, raggio_angoli);

            // Svuotamento interno
            translate([0, 0, spessore_parete])
                box_arrotondato(
                    lungh_ext - spessore_parete * 2,
                    largh_ext - spessore_parete * 2,
                    alt_base,
                    max(1, raggio_angoli - spessore_parete)
                );

            // Fori passanti LAN + 2 blocchi doppia USB (lato X+)
            translate([lungh_ext/2 - 10, lan_y - lan_larg/2, quota_z_porte])
                cube([16, lan_larg, lan_alt]);
            translate([lungh_ext/2 - 10, usb1_y - usb_larg/2, quota_z_porte])
                cube([16, usb_larg, usb_alt]);
            translate([lungh_ext/2 - 10, usb2_y - usb_larg/2, quota_z_porte])
                cube([16, usb_larg, usb_alt]);

            // Foro Micro-USB alimentazione (lato Y-)
            translate([pwr_x - pwr_larg/2, -largh_ext/2 - 6, quota_z_porte - 0.5])
                cube([pwr_larg, 14.0, pwr_alt]);
        }

        // 4 Colonnine di appoggio PCB (fori ufficiali RPi 2B+: 58 x 49 mm)
        for (fx = [pcb_x_min + 3.5, pcb_x_min + 3.5 + 58.0]) {
            for (fy = [pcb_y_min + 3.5, pcb_y_min + 3.5 + 49.0]) {
                translate([fx, fy, spessore_parete - 0.1])
                    difference() {
                        cylinder(h = alt_standoff + 0.1, d = 5.6);
                        translate([0, 0, -0.5])
                            cylinder(h = alt_standoff + 1.2, d = 2.4); // Foro vite M2.5
                    }
            }
        }
    }
}

// =========================================================
// 2. COPERCHIO BASE
// =========================================================
module coperchio_base() {
    feritoia_x = clip_larg + tolleranza * 2 + 0.4;
    feritoia_y = (cam_larg - clip_rientro * 2) + tolleranza * 2;

    difference() {
        union() {
            box_arrotondato(lungh_ext, largh_ext, spessore_coperchio, raggio_angoli);

            // Labbro d'incastro inferiore
            difference() {
                translate([0, 0, -alt_labbro])
                    box_arrotondato(
                        lungh_ext - spessore_parete * 2 - tolleranza * 2,
                        largh_ext - spessore_parete * 2 - tolleranza * 2,
                        alt_labbro,
                        max(1, raggio_angoli - spessore_parete - tolleranza)
                    );
                translate([0, 0, -alt_labbro - 0.5])
                    box_arrotondato(
                        lungh_ext - spessore_parete * 4 - tolleranza * 2,
                        largh_ext - spessore_parete * 4 - tolleranza * 2,
                        alt_labbro + 1,
                        max(1, raggio_angoli - spessore_parete * 2)
                    );
            }
        }

        // Feritoia passante per le 2 clip torretta + cavo flat CSI
        translate([cam_x_pos - feritoia_x/2, cam_y_pos - feritoia_y/2, -alt_labbro - 1])
            cube([feritoia_x, feritoia_y, spessore_coperchio + alt_labbro + 2]);
    }
}

// =========================================================
// 3. TORRETTA (clip a filo con il piano interno)
// =========================================================
module profilo_esterno_2d() {
    polygon(points = [
        [0, 0],
        [cam_prof, 0],
        [cam_prof, cam_alt],
        [cam_prof - spessore_tetto_piano, cam_alt],
        [0, altezza_retro]
    ]);
}

module profilo_interno_2d(w) {
    polygon(points = [
        [w, 0],
        [cam_prof + 1, 0],
        [cam_prof + 1, cam_alt - w],
        [cam_prof - spessore_tetto_piano - w * 0.4, cam_alt - w],
        [w, max(2, altezza_retro - w * 1.2)]
    ]);
}

module clip_aggancio_singola(lato) {
    // lato = +1 (Y+) oppure -1 (Y-)
    // Limite interno: non supera mai il piano interno della parete torretta
    y_int_limite = cam_larg/2 - cam_parete;
    y_est_clip   = cam_larg/2 - clip_rientro;
    y_int_clip   = max(y_int_limite, y_est_clip - 1.2); // spessore linguetta max fino a filo interno

    z_agg   = spessore_coperchio + clip_gioco_z;
    z_punta = z_agg + 3.2;

    translate([-clip_larg/2, 0, 0])
        rotate([0, 90, 0])
        linear_extrude(height = clip_larg)
            polygon(points = [
                [0,           lato * y_int_clip],
                [0,           lato * y_est_clip],
                [z_agg,       lato * y_est_clip],
                [z_agg,       lato * (y_est_clip + clip_dente)],
                [z_agg + 1.0, lato * (y_est_clip + clip_dente)],
                [z_punta,     lato * (y_int_clip + 0.4)],
                [z_punta,     lato * y_int_clip]
            ]);
}

module torretta() {
    union() {
        // Corpo principale chiuso sui fianchi
        difference() {
            translate([-cam_prof/2, cam_larg/2, 0])
                rotate([90, 0, 0])
                linear_extrude(height = cam_larg)
                    profilo_esterno_2d();

            translate([-cam_prof/2, (cam_larg - cam_parete * 2)/2, -0.5])
                rotate([90, 0, 0])
                linear_extrude(height = cam_larg - cam_parete * 2)
                    profilo_interno_2d(cam_parete);
        }

        // Clip allineate al piano interno (nessuna sporgenza dentro la camera)
        clip_aggancio_singola( 1);
        clip_aggancio_singola(-1);

        // Ponticello di collegamento limitato allo spessore parete
        for (lato = [-1, 1]) {
            translate([
                -clip_larg/2,
                lato > 0 ? cam_larg/2 - cam_parete : -cam_larg/2,
                0
            ])
                cube([clip_larg, cam_parete, 2.5]);
        }
    }
}

// =========================================================
// 4. COPERCHIO TORRETTA (Piastrina frontale + battuta)
// =========================================================
module coperchio_torretta() {
    w_int = cam_larg - cam_parete * 2 - tolleranza * 2;
    h_int = cam_alt  - cam_parete - tolleranza * 2;

    difference() {
        union() {
            // Piastrina frontale esterna a filo
            translate([0, -cam_larg/2, 0])
                cube([cam_piastra_sp, cam_larg, cam_alt]);

            // Battuta interna d'incastro (si inserisce nella torretta)
            translate([-battuta_prof, -w_int/2, tolleranza])
                cube([battuta_prof + 0.1, w_int, h_int]);
        }

        // Foro passante obiettivo
        translate([-battuta_prof - 1, 0, cam_alt * 0.56])
            rotate([0, 90, 0])
            cylinder(h = cam_piastra_sp + battuta_prof + 2, d = diam_foro_lente);
    }
}

// =========================================================
// DISPOSIZIONE FINALE IN BASE ALLA MODALITÀ
// =========================================================
if (modalita == "assieme") {
    color("#e8eaed") base_pcb_raspberry();
    color("#f3f4f6") translate([0, 0, alt_base]) coperchio_base();
    color("#e0e4e8")
        translate([cam_x_pos, cam_y_pos, alt_base + spessore_coperchio])
        rotate([0, 0, cam_rot_z])
        torretta();
    color("#ffffff")
        translate([cam_x_pos, cam_y_pos, alt_base + spessore_coperchio])
        rotate([0, 0, cam_rot_z])
        translate([cam_prof/2, 0, 0])
        coperchio_torretta();
}
else if (modalita == "esploso") {
    color("#e8eaed") base_pcb_raspberry();
    color("#f3f4f6") translate([0, 0, alt_base + 22]) coperchio_base();
    color("#e0e4e8")
        translate([cam_x_pos, cam_y_pos, alt_base + spessore_coperchio + 52])
        rotate([0, 0, cam_rot_z])
        torretta();
    color("#ffffff")
        translate([cam_x_pos, cam_y_pos, alt_base + spessore_coperchio + 52])
        rotate([0, 0, cam_rot_z])
        translate([cam_prof/2 + 18, 0, 0])
        coperchio_torretta();
}
else if (modalita == "stampa") {
    // 1. Base dritta su Z = 0
    base_pcb_raspberry();

    // 2. Coperchio base capovolto su Z = 0 (zero supporti)
    translate([0, largh_ext + 12, spessore_coperchio])
        rotate([180, 0, 0])
        coperchio_base();

    // 3. Torretta su un fianco su Z = 0 (zero supporti + clip resistenti)
    translate([lungh_ext/2 + 25, 0, cam_larg/2])
        rotate([90, 0, 0])
        torretta();

    // 4. Coperchio torretta sdraiato sulla faccia frontale su Z = 0
    translate([lungh_ext/2 + 25, 45, cam_piastra_sp])
        rotate([0, 90, 0])
        coperchio_torretta();
}
else if (modalita == "base") {
    base_pcb_raspberry();
}
else if (modalita == "coperchio") {
    translate([0, 0, spessore_coperchio])
        rotate([180, 0, 0])
        coperchio_base();
}
else if (modalita == "torretta") {
    translate([0, 0, cam_larg/2])
        rotate([90, 0, 0])
        torretta();
}
else if (modalita == "coperchio_torretta") {
    translate([0, 0, cam_piastra_sp])
        rotate([0, 90, 0])
        coperchio_torretta();
}