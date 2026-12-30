// =========================================================
// STARFINDER - GUSCIO RASPBERRY PI 2B / B+ CON TORRETTA CAM
// 4 pezzi separati: Base PCB, Coperchio Base, Torretta, Coperchio Torretta
// Clip PLA su base/coperchio e torretta + coperchio cam a cornice su 3 lati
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

/* [Clip di Fissaggio Coperchio -> Base (tarate per PLA)] */
clip_base_pos_x   = [-20.0, 20.0]; // Posizioni X sui lati Y+ e Y-
clip_base_larg    = 10.0;          // Larghezza linguetta lungo X
clip_base_spess   = 1.2;           // Multiplo esatto di 0.4 mm (3 linee piene)
clip_base_lung    = 9.5;           // Lunghezza braccio elastico
clip_base_z_agg   = 5.0;           // Distanza inizio dentino sotto il coperchio
clip_base_dente   = 0.65;          // Sporgenza dentino addolcita per PLA

/* [Quote Fori Porte - Verificate su RPi 2B / B+] */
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
pwr_larg  = 12.0;
pwr_alt   = 7.5;

/* [Torretta Fotocamera - Vano Profondo con Fondo Piatto (mm)] */
cam_x_pos            = -4.0; // Posizione X sul coperchio
cam_y_pos            = 0.0;
cam_larg             = 30.0; // Larghezza esterna (Y) -> vano interno 25.6 mm
cam_prof             = 26.0; // Profondità totale
cam_alt              = 29.0; // Altezza totale
spessore_tetto_piano = 10.5; // Tratto piano superiore
altezza_retro        = 14.0; // Altezza parete verticale posteriore
cam_parete           = 2.2;  // Spessore pareti laterali e superiore torretta
cam_vano_prof        = 9.0;  // Profondità utile vano PCB (dalla faccia frontale)
cam_piastra_sp       = 3.0;  // Spessore piastrina frontale
cam_rot_z            = 180;  // 180 = lente opposta a LAN/USB

/* [4 Colonnine Interne Porta-PCB Camera (mm)] */
cam_pcb_interasse_y = 21.0; // Interasse orizzontale fori PCB (std RPi Cam)
cam_pcb_interasse_z = 12.5; // Interasse verticale fori PCB (std RPi Cam)
cam_boss_diam       = 4.2;  // Diametro esterno sporgenza
cam_boss_foro       = 1.8;  // Foro centrale per vite M2 / perno
cam_boss_alt        = 3.0;  // Sporgenza dal piano piatto interno

/* [Clip di Fissaggio Torretta su Coperchio (tarate per PLA)] */
clip_larg    = 8.0;  // Larghezza linguetta lungo X
clip_spess   = 1.2;  // Multiplo esatto di 0.4 mm (3 linee piene)
clip_rientro = 1.0;  // Rientro dal bordo esterno torretta
clip_dente   = 0.85; // Dentino addolcito per PLA
clip_gioco_z = 0.25; // Gioco verticale sotto il coperchio

/* [Cornice 3 Lati + Micro-denti Coperchio Torretta (tarati per PLA)] */
cop_clip_larg   = 10.0; // Altezza aletta elastica lungo Z
cop_clip_spess  = 1.2;  // Multiplo esatto di 0.4 mm (3 perimetri pieni)
cop_clip_lung   = 8.5;  // Profondità a filo di cornice e alette
cop_clip_dente  = 0.6;  // Sporgenza micro-dente smussato a 45°
cop_clip_gioco  = 0.35; // Gioco anti-saldatura tra torretta e cornice
cop_clip_smusso = 0.4;  // Invito/chamfer sul bordo interno della cornice
cop_scarico     = 1.4;  // Fessura di scarico sopra/sotto ogni aletta

/* [Foro Obiettivo] */
diam_foro_lente = 14.5;

// Centro locale X delle clip inferiori (allineato al vano PCB anteriore)
x_clip_local = cam_prof/2 - cam_vano_prof/2;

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
// 1. BASE PCB RASPBERRY (con 4 finestre di aggancio coperchio)
// =========================================================
module base_pcb_raspberry() {
    finestra_w     = clip_base_larg + 0.8;
    finestra_z_top = alt_base - (clip_base_z_agg - 0.2);
    finestra_z_bot = alt_base - (clip_base_z_agg + clip_base_dente + 1.5);
    finestra_h     = finestra_z_top - finestra_z_bot;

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

            // 4 Finestre di aggancio per le clip del coperchio (lati Y+ e Y-)
            for (cx = clip_base_pos_x) {
                translate([cx - finestra_w/2, -largh_ext/2 - 1, finestra_z_bot])
                    cube([finestra_w, largh_ext + 2, finestra_h]);
            }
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
// 2. COPERCHIO BASE (con 4 clip elastiche PLA + feritoia allineata)
// =========================================================
module clip_base_singola(lato) {
    y_est = largh_ext/2 - spessore_parete - tolleranza;
    y_int = y_est - clip_base_spess;

    z1 = clip_base_z_agg;
    z2 = z1 + clip_base_dente;
    z3 = z2 + 1.2;
    z4 = clip_base_lung;

    translate([-clip_base_larg/2, 0, 0])
        rotate([0, 90, 0])
        linear_extrude(height = clip_base_larg)
            polygon(points = [
                [-0.2, lato * y_int],
                [-0.2, lato * y_est],
                [z1,   lato * y_est],
                [z2,   lato * (y_est + clip_base_dente)],
                [z3,   lato * (y_est + clip_base_dente)],
                [z4,   lato * (y_int + 0.4)],
                [z4,   lato * y_int]
            ]);
}

module coperchio_base() {
    feritoia_x     = clip_larg + tolleranza * 2 + 0.4;
    feritoia_y     = (cam_larg - clip_rientro * 2) + tolleranza * 2;
    feritoia_x_pos = cam_x_pos + x_clip_local * cos(cam_rot_z);
    feritoia_y_pos = cam_y_pos + x_clip_local * sin(cam_rot_z);

    difference() {
        union() {
            box_arrotondato(lungh_ext, largh_ext, spessore_coperchio, raggio_angoli);

            // Labbro d'incastro inferiore con scarichi per la flessione delle clip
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
                // Scarichi sul labbro attorno alle 4 clip
                for (cx = clip_base_pos_x) {
                    translate([cx - (clip_base_larg + 2.4)/2, -largh_ext/2, -alt_labbro - 0.5])
                        cube([clip_base_larg + 2.4, largh_ext, alt_labbro + 1.0]);
                }
            }

            // 4 Clip elastiche di aggancio alla base
            for (cx = clip_base_pos_x) {
                translate([cx, 0, 0]) {
                    clip_base_singola( 1);
                    clip_base_singola(-1);
                }
            }
        }

        // Feritoia passante allineata esattamente sotto il vano PCB e le 2 clip
        translate([feritoia_x_pos - feritoia_x/2, feritoia_y_pos - feritoia_y/2, -alt_labbro - 1])
            cube([feritoia_x, feritoia_y, spessore_coperchio + alt_labbro + 2]);
    }
}

// =========================================================
// 3. TORRETTA (Fondo piatto + 4 boss PCB + scalfature esterne + 2 clip PLA)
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

module clip_aggancio_singola(lato) {
    y_int_limite = cam_larg/2 - cam_parete;
    y_est_clip   = cam_larg/2 - clip_rientro;
    y_int_clip   = max(y_int_limite, y_est_clip - clip_spess);

    z_agg   = spessore_coperchio + clip_gioco_z;
    z_punta = z_agg + 3.2;

    translate([x_clip_local - clip_larg/2, 0, 0])
        rotate([0, 90, 0])
        linear_extrude(height = clip_larg)
            polygon(points = [
                [-0.5,        lato * y_int_clip],
                [-0.5,        lato * y_est_clip],
                [z_agg,       lato * y_est_clip],
                [z_agg,       lato * (y_est_clip + clip_dente)],
                [z_agg + 1.0, lato * (y_est_clip + clip_dente)],
                [z_punta,     lato * (y_int_clip + 0.4)],
                [z_punta,     lato * y_int_clip]
            ]);
}

module torretta() {
    x_fondo_vano = cam_prof/2 - cam_vano_prof;
    z_centro_pcb = cam_alt * 0.56;

    // Quote scalfature esterne per i micro-denti del coperchio torretta
    scalf_prof = 0.65;                // Profondità sul fianco (lascia 1.55 mm pieni)
    scalf_x_w  = 2.4;                 // Larghezza scalfatura lungo X
    scalf_x_c  = cam_prof/2 - 6.1;    // Centrata sulla cresta del micro-dente
    scalf_z_h  = cop_clip_larg + 0.6; // Altezza scalfatura (blocca anche Z)

    union() {
        // Corpo principale con vano anteriore profondo e 2 scalfature esterne
        difference() {
            translate([-cam_prof/2, cam_larg/2, 0])
                rotate([90, 0, 0])
                linear_extrude(height = cam_larg)
                    profilo_esterno_2d();

            // Scavo rettangolare frontale (aperto davanti e sotto per cavo CSI)
            translate([x_fondo_vano, -(cam_larg/2 - cam_parete), -0.5])
                cube([
                    cam_vano_prof + 1.0,
                    cam_larg - cam_parete * 2,
                    cam_alt - cam_parete + 0.5
                ]);

            // 2 Scalfature esterne sui fianchi Y+ e Y- per i micro-denti del coperchio
            for (lato = [-1, 1]) {
                translate([
                    scalf_x_c - scalf_x_w/2,
                    lato > 0 ? cam_larg/2 - scalf_prof : -cam_larg/2 - 0.5,
                    cam_alt/2 - scalf_z_h/2
                ])
                    cube([scalf_x_w, scalf_prof + 0.5, scalf_z_h]);
            }
        }

        // 4 Sporgenze cilindriche forate per incastro/viti PCB camera
        for (sy = [-1, 1]) {
            for (sz = [-1, 1]) {
                translate([
                    x_fondo_vano - 0.2,
                    sy * cam_pcb_interasse_y / 2,
                    z_centro_pcb + sz * cam_pcb_interasse_z / 2
                ])
                    rotate([0, 90, 0])
                    difference() {
                        cylinder(h = cam_boss_alt + 0.2, d = cam_boss_diam);
                        translate([0, 0, -0.5])
                            cylinder(h = cam_boss_alt + 1.2, d = cam_boss_foro);
                    }
            }
        }

        // 2 Clip a scatto inferiori allineate al vano PCB e al piano interno
        clip_aggancio_singola( 1);
        clip_aggancio_singola(-1);
    }
}

// =========================================================
// 4. COPERCHIO TORRETTA (Cornice 3 lati a filo + 2 alette con scarichi)
// =========================================================
module micro_clip_coperchio_pos() {
    y_int   = cam_larg/2 + cop_clip_gioco;
    y_est   = y_int + cop_clip_spess;
    y_dente = y_int - cop_clip_dente;

    x1 = -5.0;
    x2 = x1 - cop_clip_dente; // Rampa 45° verso l'interno
    x3 = x2 - 1.0;            // Cresta piatta di aggancio
    x4 = -cop_clip_lung;      // Punta a filo con la cornice

    translate([0, 0, cam_alt/2 - cop_clip_larg/2])
        linear_extrude(height = cop_clip_larg)
            polygon(points = [
                [0.2, y_est],
                [0.2, y_int],
                [x1,  y_int],
                [x2,  y_dente],
                [x3,  y_dente],
                [x4,  y_int + 0.3],
                [x4,  y_est]
            ]);
}

module coperchio_torretta() {
    w_int = cam_larg + 2 * cop_clip_gioco;
    w_cop = w_int + 2 * cop_clip_spess;
    h_int = cam_alt + cop_clip_gioco;
    h_cop = h_int + cop_clip_spess;

    difference() {
        union() {
            // Piastrina frontale raccordata a filo con la cornice su 3 lati
            translate([0, -w_cop/2, 0])
                cube([cam_piastra_sp, w_cop, h_cop]);

            // Cornice esterna continua su 3 lati (fianchi Y+/Y- e tetto Z+, aperta sotto)
            difference() {
                translate([-cop_clip_lung, -w_cop/2, 0])
                    cube([cop_clip_lung + 0.2, w_cop, h_cop]);

                // Svuotamento interno per abbracciare la torretta
                translate([-cop_clip_lung - 0.5, -w_int/2, -1])
                    cube([cop_clip_lung + 0.5, w_int, h_int + 1]);

                // Invito/smusso all'imbocco della cornice per facilitare l'inserimento
                translate([-cop_clip_lung - 0.5, -(w_int + 2 * cop_clip_smusso)/2, -1])
                    hull() {
                        translate([0, cop_clip_smusso, 0])
                            cube([0.1, w_int, h_int + 2]);
                        translate([cop_clip_smusso * 1.5, 0, 0])
                            cube([0.1, w_int + 2 * cop_clip_smusso, h_int + 2]);
                    }

                // Scarico laterale completo attorno alle 2 alette (lascia le linguette libere)
                translate([
                    -cop_clip_lung - 0.5,
                    -w_cop/2 - 1,
                    cam_alt/2 - cop_clip_larg/2 - cop_scarico
                ])
                    cube([
                        cop_clip_lung + 0.5,
                        w_cop + 2,
                        cop_clip_larg + 2 * cop_scarico
                    ]);
            }

            // 2 Alette elastiche con micro-denti, a filo con la cornice esterna
            micro_clip_coperchio_pos();
            mirror([0, 1, 0])
                micro_clip_coperchio_pos();
        }

        // Foro passante obiettivo
        translate([-1, 0, cam_alt * 0.56])
            rotate([0, 90, 0])
            cylinder(h = cam_piastra_sp + 2, d = diam_foro_lente);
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

    // 2. Coperchio base capovolto su Z = 0 (clip verso l'alto, zero supporti)
    translate([0, largh_ext + 12, spessore_coperchio])
        rotate([180, 0, 0])
        coperchio_base();

    // 3. Torretta su un fianco su Z = 0 (clip robuste in PLA)
    translate([lungh_ext/2 + 25, 0, cam_larg/2])
        rotate([90, 0, 0])
        torretta();

    // 4. Coperchio torretta sdraiato sulla faccia frontale su Z = 0 (cornice verso l'alto)
    translate([lungh_ext/2 + 25, 48, cam_piastra_sp])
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