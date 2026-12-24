// Where the lamps of each model are, measured on the models (metres, |x| across and y above the road; every
// line counts for both sides). kind end shape numbers [@source]
//   kind   h low beam bulb, t tail + brake, i indicator, r reverse, f fog; - = not a lamp, never lit
//   end    F front, R rear
//   shape  r x0 x1 y0 y1 (x0 = 0: one lamp in the middle), o x y rx ry
//   source @head / @tail or a material name: the model's own lens, cut to that outline. Without one the
//          patch is laid on the outermost surface there, for lenses that are painted or sit behind a cover.
const ambassador = 'h F o .72 .82 .105 .105; i F r 0 2 0 .7 @amber; i R r 0 2 0 2 @amber; r R r 0 2 0 2 @reverse';
const jeep = 'h F o .55 1.085 .085 .085; i F r .762 .872 .997 1.07; f F o .823 .68 .038 .036; t R r .612 .728 .94 1.05; i R r .612 .728 1.058 1.112; r R r .6 .725 .607 .676';
export const LAMP_PLAN = {
  Fortuner: 'h F r .634 .674 1.036 1.078; h F r .704 .747 1.04 1.084; i F r .695 .9 .95 1.14 @head; - R r 0 2 0 .8; i R r .64 .83 1.232 1.262; r R r .68 .8 1.163 1.19',
  ScorpioS11: 'h F o .766 .998 .05 .05; i F r 0 2 0 2 @^amber_lens; f F r 0 2 0 2 @foglight_lens; i R o .753 1.237 .037 .037; r R o .763 1.068 .037 .037',
  Scorpio: 'h F o .763 1.02 .036 .036; h F r .545 .645 .965 1.03; i F r 0 .9 0 1.1 @indicator_[lr]f; i F r .59 .78 .925 .95; f F o .644 .675 .024 .02; - R r 0 2 0 .8; i R r .67 .83 1.138 1.168; r R r .605 .69 .487 .545',
  Thar: jeep, Roxx: jeep,
  Bolero: 'h F o .622 .888 .096 .096; i F r .56 .755 .948 .98; i F r .738 .79 .875 .95; t R r .66 .805 .885 .952; t R r .66 .805 .7 .735; r R r .66 .805 .828 .876; i R r .66 .805 .738 .792',
  Swift: 'h F o .653 .785 .06 .055; i F r 0 .7 0 .9 @indicator; f F r 0 2 0 .7 @foglight_[lr]; - R r 0 2 0 .6; i R r .645 .755 .81 .885; r R r .53 .637 .79 .875',
  Baleno: 'h F o .698 .8 .034 .034; - F r 0 2 0 .6; f F o .685 .453 .036 .036; i F r .55 .625 .725 .785; i R r .64 .735 .98 1.02; r R r .55 .63 .98 1.02',
  Alto: 'h F o .505 .745 .062 .06; i F o .625 .8 .034 .04; i R o .578 .835 .042 .038; r R o .6 .91 .038 .034',
  Brezza: 'h F r .607 .668 .905 .963; h F r .712 .775 .908 .967; - F r 0 2 0 .75; f F r .673 .75 .565 .602; i F r .775 .84 .86 1 @head; i R r .668 .742 1.016 1.056; r R r .52 .6 1.02 1.055',
  Ertiga: 'h F o .587 .845 .04 .04; h F o .699 .868 .042 .042; i F r 0 2 0 2 @indicator; f F r 0 2 0 .7 @foglight_[lr]; i R r 0 2 0 2 @indicator; r R r 0 2 0 2 @revlight',
  Creta: 'h F r .68 .785 .722 .772; h F r .68 .785 .632 .68; i F r .66 .85 .9 1 @head; i R r 0 2 0 2 @orange_glass',
  Innova: 'h F o .54 .97 .035 .03; h F o .68 .985 .035 .03; i F r .8 1 .5 .85 @head; i R r .66 .82 1.12 1.155 @tail',
  M800: 'h F o .505 .675 .09 .075; i F r 0 2 0 .6 @amber; i R r 0 2 .775 .9 @tail; r R r 0 2 0 2 @reverse',
  Omni: 'h F o .52 .8 .075 .075; i F r 0 2 0 .7 @amber; t R r .625 .688 .757 .808; i R r 0 2 0 2 @amber',
  Eeco: 'h F o .525 .885 .09 .078; i F r .64 .715 .79 .94; i R r .655 .725 .875 .94; r R r .66 .72 .765 .8',
  Nano: 'h F o .447 .83 .042 .042; i F r 0 2 0 2 @amber; - R r 0 .3 0 .6; i R r .4 2 .87 .935 @tail',
  City: 'h F r .56 .7 .75 .802; - F r .8 2 .95 2; i F r .74 .82 .7 .86 @head; i R r .64 .9 .87 .925 @tail; r R r .42 .56 .89 .925',
  Ambassador: ambassador, AmbyTaxi: ambassador,
  Ace: 'h F o .515 .8 .066 .066; i F r 0 2 .6 .9 @amber; i R r 0 2 .3 .6 @amber; r R r 0 2 .3 .6 @reverse',
  Auto: 'h F o .17 .866 .05 .05; i F r 0 2 0 2 @indicator; i R r 0 2 0 2 @indicator; r R r 0 2 0 2 @revlight',
  Erick: 'h F o 0 1.03 .066 .066; i F r 0 2 .8 1 @erk_amber; t R r .343 .438 .55 .655; i R r .343 .438 .668 .71',
  Truck: 'h F r .8 1.075 1.31 1.445; i F r .7 1.2 1.47 1.65 @head; f F o .97 .994 .046 .046; i R r 0 2 0 9 @truck_amber',
  Bus: 'h F o .923 1.22 .125 .125; h F o 1.225 1.22 .125 .125; i F r 0 2 0 2 @Light_Indicator; i R r 0 2 0 9 @Light_Indicator; r R r 1.175 1.4 1.24 1.42',
  Hatchback_01: 'h F o .47 .8 .07 .055; i F p .42 .9 .5 .965 .58 1 .59 .955; i R r .585 .645 1.02 1.07',
  Hatchback_02: 'h F o .59 .755 .06 .045; i F r .52 .67 .845 .895; i R r .62 .71 .89 .96',
  EV_01: 'h F r .54 .65 .69 .735; i F r .52 .67 .585 .642; - R r 0 2 0 2; t R r .51 .63 .8 .843; t R r .51 .63 .712 .752; r R r .51 .63 .772 .795; i R r .59 .63 .375 .51',
  EV_02: 'h F r .49 .6 1.01 1.075; h F r .63 .73 1.01 1.075; - F r 0 2 0 .95; i F r .735 .79 1.01 1.08; f F r .7 .76 .745 .8; - R r 0 2 0 1; t R p .765 .68 .8 .57 .825 .565 .83 .74 .785 .83; i R p .74 .83 .755 .7 .775 .71 .785 .83',
  SUV_04: 'h F o .66 .955 .05 .03; i F p .76 .925 .86 .935 .86 .99 .83 1.0; i R p .672 1.155 .742 1.155 .757 1.24 .69 1.25',
  Luxury_01: 'h F r .63 .77 .66 .71; i F r .6 .77 .61 .642; i R r .59 .735 .805 .846',
  Luxury_02: 'h F o .635 .715 .04 .04; i F p .47 .675 .58 .675 .58 .74 .47 .715; i R r .565 .725 .83 .882',
  // the traffic pack files roof beacons and turn lamps under the head lamps
  Emergency_01: '- F r 0 2 1.7 3; h F o .6 .905 .06 .055; i R r .67 .785 .83 .895',
  Emergency_02: '- F r 0 2 1.9 3; h F o .66 .96 .07 .07; i R r .755 .815 .93 1',
  Emergency_03: '- F r 0 2 2.3 3; - F r .865 2 0 1; h F o .75 .81 .07 .07; i F o .925 .755 .05 .05; i R r .805 .885 .515 .575',
  Motorbike_01: '- F r .14 1 0 2; h F o 0 .905 .05 .036; i F r .152 .198 .855 .905; i R r .152 .198 .665 .715',
  Rickshaw_01: '- F r .3 1 .95 1.2',   // the far stand-in of every auto: no patches, so no extra draw
  Rickshaw_02: '- F r .3 1 .95 1.2; h F o 0 .595 .07 .07; i F r .39 .56 1.01 1.08; i R r .33 .42 .85 .9',
  Rickshaw_03: '- F r .25 1 .97 1.2; h F r .34 .43 .86 .91; i F r .3 .48 1.02 1.07; i R r .38 .46 .545 .6',
  Rickshaw_04: '- F r .25 1 .97 1.2; h F r .34 .43 .86 .91; i F r .3 .48 1.02 1.07; i R r .38 .46 .545 .6',
  Motorbike_03: '- F r .12 1 0 2; h F o 0 .9 .075 .075; i F o .172 .88 .035 .027; i R o .14 .6 .034 .026',
  Classic350: 'h F o 0 .985 .06 .06; i F o .195 .905 .034 .026; i R o .17 .702 .034 .026',
  Pulsar150: 'h F o 0 .89 .07 .05; i F o .216 .92 .031 .018; i R o .13 .921 .031 .018',
  YBR125: 'h F o 0 .916 .06 .06; i F o .13 .888 .027 .017; - R r 0 2 .85 1.1; t R r 0 .057 .802 .835; i R o .135 .735 .026 .017',
  SplendorPlus: 'h F o 0 .94 .06 .05; - R r 0 2 .85 1.1; t R r 0 .057 .805 .838; i R o .135 .733 .026 .017',
  Motorbike_02: 'h F o 0 .86 .08 .04; i F r 0 2 .9 1.2 @indicator; i R o .109 .625 .028 .011',
};
