const { t, tp } = require("./strings");
"use strict";
/*
 * The Reference module's bundled content.
 *
 * This file is deliberately data-only (plus small pure helpers) so the sheet can
 * be searched and tested without Obsidian. Everything here is written for this
 * plugin; no third-party dataset, formula-sheet PDF or calculator code is bundled.
 * Formulas are study aids, not a substitute for the formula sheet supplied with a
 * particular exam. See NOTICES.md.
 */

const DEFAULT_REFERENCE_SETTINGS = {
  enabled: true, // on by default; turn off under Settings, Global, Modules
  hideDuringTests: true, // a timed test should not have a reference panel beside it
  hideCalculatorDuringTests: true, // even when the panel is allowed, a no-calculator section hides the calculator
  calculator: true, // the local calculator tab is available when Reference is on
  complexCalculator: false, // opt-in complex arithmetic in the calculator
  defaultSubject: "all", // "all" | math | physics | chemistry | biology
};

const REFERENCE_SUBJECTS = [
  { id: "all", label: () => t("reference-data_0001") },
  { id: "math", label: () => t("reference-data_0002") },
  { id: "physics", label: () => t("reference-data_0003") },
  { id: "chemistry", label: () => t("reference-data_0004") },
  { id: "biology", label: () => t("reference-data_0005") },
];

const FORMULAS = [
  // ---------------------------------------------------------------- math
  {
    id: "quadratic",
    subject: "math",
    name: "Quadratic formula", label: () => t("reference-data_formula_001"),
    formula: "x = (-b +/- sqrt(b^2 - 4ac)) / 2a",
    note: "For ax^2 + bx + c = 0, with a != 0.", noteLabel: () => t("reference-data_fnote_001"),
  },
  {
    id: "slope",
    subject: "math",
    name: "Slope", label: () => t("reference-data_formula_002"),
    formula: "m = (y2 - y1) / (x2 - x1)",
    note: "Rise over run for the line through two points.", noteLabel: () => t("reference-data_fnote_002"),
  },
  {
    id: "distance",
    subject: "math",
    name: "Distance between points", label: () => t("reference-data_formula_003"),
    formula: "d = sqrt((x2 - x1)^2 + (y2 - y1)^2)",
    note: "The length of the segment joining two points.", noteLabel: () => t("reference-data_fnote_003"),
  },
  {
    id: "midpoint",
    subject: "math",
    name: "Midpoint", label: () => t("reference-data_formula_004"),
    formula: "M = ((x1 + x2) / 2, (y1 + y2) / 2)",
    note: "The point halfway between two points.", noteLabel: () => t("reference-data_fnote_004"),
  },
  {
    id: "circle-area",
    subject: "math",
    name: "Area of a circle", label: () => t("reference-data_formula_005"),
    formula: "A = pi r^2",
    note: "r is the radius.", noteLabel: () => t("reference-data_fnote_005"),
  },
  {
    id: "circle-circumference",
    subject: "math",
    name: "Circumference of a circle", label: () => t("reference-data_formula_006"),
    formula: "C = 2 pi r",
    note: "r is the radius; C = pi d for diameter d.", noteLabel: () => t("reference-data_fnote_006"),
  },
  {
    id: "pythagorean",
    subject: "math",
    name: "Pythagorean theorem", label: () => t("reference-data_formula_007"),
    formula: "a^2 + b^2 = c^2",
    note: "For a right triangle, c is the hypotenuse.", noteLabel: () => t("reference-data_fnote_007"),
  },
  {
    id: "arithmetic-sequence",
    subject: "math",
    name: "Arithmetic sequence", label: () => t("reference-data_formula_008"),
    formula: "a_n = a_1 + (n - 1)d",
    note: "d is the common difference.", noteLabel: () => t("reference-data_fnote_008"),
  },
  {
    id: "geometric-sequence",
    subject: "math",
    name: "Geometric sequence", label: () => t("reference-data_formula_009"),
    formula: "a_n = a_1 r^(n - 1)",
    note: "r is the common ratio.", noteLabel: () => t("reference-data_fnote_009"),
  },
  {
    id: "compound-interest",
    subject: "math",
    name: "Compound interest", label: () => t("reference-data_formula_010"),
    formula: "A = P(1 + r/n)^(nt)",
    note: "P principal, r annual rate as a decimal, n compounds per year.", noteLabel: () => t("reference-data_fnote_010"),
  },
  {
    id: "exponential-growth",
    subject: "math",
    name: "Exponential growth or decay", label: () => t("reference-data_formula_011"),
    formula: "y = a(1 + r)^t",
    note: "r is the growth rate; use a negative r for decay.", noteLabel: () => t("reference-data_fnote_011"),
  },
  {
    id: "log-product",
    subject: "math",
    name: "Logarithm product rule", label: () => t("reference-data_formula_012"),
    formula: "log_b(xy) = log_b(x) + log_b(y)",
    note: "Also log_b(x/y) = log_b(x) - log_b(y).", noteLabel: () => t("reference-data_fnote_012"),
  },
  {
    id: "change-of-base",
    subject: "math",
    name: "Change of base", label: () => t("reference-data_formula_013"),
    formula: "log_b(x) = ln(x) / ln(b)",
    note: "Useful when a calculator only has ln or log base 10.", noteLabel: () => t("reference-data_fnote_013"),
  },
  {
    id: "probability-complement",
    subject: "math",
    name: "Complement rule", label: () => t("reference-data_formula_014"),
    formula: "P(A') = 1 - P(A)",
    note: "The probability that A does not happen.", noteLabel: () => t("reference-data_fnote_014"),
  },
  {
    id: "conditional-probability",
    subject: "math",
    name: "Conditional probability", label: () => t("reference-data_formula_015"),
    formula: "P(A | B) = P(A and B) / P(B)", formulaLabel: () => t("reference-data_ftext_001"),
    note: "Requires P(B) > 0.", noteLabel: () => t("reference-data_fnote_015"),
  },
  {
    id: "binomial-probability",
    subject: "math",
    name: "Binomial probability", label: () => t("reference-data_formula_016"),
    formula: "P(X = k) = C(n, k) p^k (1 - p)^(n - k)",
    note: "C(n, k) is the number of ways to choose k successes from n trials.", noteLabel: () => t("reference-data_fnote_016"),
  },
  {
    id: "standard-deviation",
    subject: "math",
    name: "Standard deviation of a sample", label: () => t("reference-data_formula_017"),
    formula: "s = sqrt(sum((x - mean)^2) / (n - 1))", formulaLabel: () => t("reference-data_ftext_002"),
    note: "Use n in the denominator for a population standard deviation.", noteLabel: () => t("reference-data_fnote_017"),
  },
  {
    id: "z-score",
    subject: "math",
    name: "z-score", label: () => t("reference-data_formula_018"),
    formula: "z = (x - mean) / standard deviation", formulaLabel: () => t("reference-data_ftext_003"),
    note: "How many standard deviations a value lies from the mean.", noteLabel: () => t("reference-data_fnote_018"),
  },

  // ------------------------------------------------------------- physics
  {
    id: "velocity-time",
    subject: "physics",
    name: "Velocity with constant acceleration", label: () => t("reference-data_formula_019"),
    formula: "v = v0 + at",
    note: "v0 is the initial velocity.", noteLabel: () => t("reference-data_fnote_019"),
  },
  {
    id: "displacement-time",
    subject: "physics",
    name: "Displacement with constant acceleration", label: () => t("reference-data_formula_020"),
    formula: "dx = v0 t + (1/2) a t^2",
    note: "dx is the change in position.", noteLabel: () => t("reference-data_fnote_020"),
  },
  {
    id: "velocity-squared",
    subject: "physics",
    name: "Velocity and displacement", label: () => t("reference-data_formula_021"),
    formula: "v^2 = v0^2 + 2 a dx",
    note: "Useful when time is not known.", noteLabel: () => t("reference-data_fnote_021"),
  },
  {
    id: "newtons-second-law",
    subject: "physics",
    name: "Newton's second law", label: () => t("reference-data_formula_022"),
    formula: "F_net = m a",
    note: "Force is in newtons when mass is in kg and acceleration in m/s^2.", noteLabel: () => t("reference-data_fnote_022"),
  },
  {
    id: "weight",
    subject: "physics",
    name: "Weight", label: () => t("reference-data_formula_023"),
    formula: "W = m g",
    note: "Near Earth, g is about 9.8 m/s^2.", noteLabel: () => t("reference-data_fnote_023"),
  },
  {
    id: "work",
    subject: "physics",
    name: "Work", label: () => t("reference-data_formula_024"),
    formula: "W = F d cos(theta)",
    note: "Only the force component along the displacement does work.", noteLabel: () => t("reference-data_fnote_024"),
  },
  {
    id: "power",
    subject: "physics",
    name: "Power", label: () => t("reference-data_formula_025"),
    formula: "P = W / t",
    note: "The rate at which work is done.", noteLabel: () => t("reference-data_fnote_025"),
  },
  {
    id: "kinetic-energy",
    subject: "physics",
    name: "Kinetic energy", label: () => t("reference-data_formula_026"),
    formula: "K = (1/2) m v^2",
    note: "Energy of motion, in joules.", noteLabel: () => t("reference-data_fnote_026"),
  },
  {
    id: "gravitational-potential-energy",
    subject: "physics",
    name: "Gravitational potential energy", label: () => t("reference-data_formula_027"),
    formula: "U = m g h",
    note: "h is the height above the reference level.", noteLabel: () => t("reference-data_fnote_027"),
  },
  {
    id: "momentum",
    subject: "physics",
    name: "Momentum", label: () => t("reference-data_formula_028"),
    formula: "p = m v",
    note: "A vector with the same direction as velocity.", noteLabel: () => t("reference-data_fnote_028"),
  },
  {
    id: "impulse",
    subject: "physics",
    name: "Impulse", label: () => t("reference-data_formula_029"),
    formula: "J = F dt = dp",
    note: "Impulse equals the change in momentum.", noteLabel: () => t("reference-data_fnote_029"),
  },
  {
    id: "ohms-law",
    subject: "physics",
    name: "Ohm's law", label: () => t("reference-data_formula_030"),
    formula: "V = I R",
    note: "V in volts, I in amperes, R in ohms.", noteLabel: () => t("reference-data_fnote_030"),
  },
  {
    id: "electrical-power",
    subject: "physics",
    name: "Electrical power", label: () => t("reference-data_formula_031"),
    formula: "P = I V = V^2 / R",
    note: "The second form uses Ohm's law to replace I.", noteLabel: () => t("reference-data_fnote_031"),
  },
  {
    id: "wave-speed",
    subject: "physics",
    name: "Wave speed", label: () => t("reference-data_formula_032"),
    formula: "v = f lambda",
    note: "f is frequency and lambda is wavelength.", noteLabel: () => t("reference-data_fnote_032"),
  },
  {
    id: "period-frequency",
    subject: "physics",
    name: "Period and frequency", label: () => t("reference-data_formula_033"),
    formula: "T = 1 / f",
    note: "Period is seconds per cycle; frequency is cycles per second.", noteLabel: () => t("reference-data_fnote_033"),
  },
  {
    id: "lens-equation",
    subject: "physics",
    name: "Thin lens equation", label: () => t("reference-data_formula_034"),
    formula: "1/f = 1/do + 1/di",
    note: "do is object distance and di is image distance.", noteLabel: () => t("reference-data_fnote_034"),
  },
  {
    id: "heat-energy",
    subject: "physics",
    name: "Heat energy", label: () => t("reference-data_formula_035"),
    formula: "q = m c dT",
    note: "c is specific heat capacity and dT is the temperature change.", noteLabel: () => t("reference-data_fnote_035"),
  },

  // ----------------------------------------------------------- chemistry
  // AP Chemistry Equations and Constants (2025), plus a few general study aids.
  {
    id: "ap-unit-hertz",
    subject: "chemistry",
    name: "Hertz", label: () => t("reference-data_formula_036"),
    formula: "1 hertz = 1 s^-1",
    note: "AP Chemistry unit conversion: frequency is per second.", noteLabel: () => t("reference-data_fnote_036"),
  },
  {
    id: "ap-unit-pressure",
    subject: "chemistry",
    name: "Pressure conversion", label: () => t("reference-data_formula_037"),
    formula: "1 atm = 760 mm Hg = 760 torr",
    note: "AP Chemistry unit conversion for pressure.", noteLabel: () => t("reference-data_fnote_037"),
  },
  {
    id: "ap-unit-kelvin",
    subject: "chemistry",
    name: "Kelvin from Celsius", label: () => t("reference-data_formula_038"),
    formula: "K = °C + 273.15",
    note: "AP Chemistry unit conversion for temperature.", noteLabel: () => t("reference-data_fnote_038"),
  },
  {
    id: "ap-unit-volt",
    subject: "chemistry",
    name: "Volt", label: () => t("reference-data_formula_039"),
    formula: "1 volt = 1 joule/coulomb", formulaLabel: () => t("reference-data_ftext_004"),
    note: "AP Chemistry unit conversion for electric potential.", noteLabel: () => t("reference-data_fnote_039"),
  },
  {
    id: "ap-unit-ampere",
    subject: "chemistry",
    name: "Ampere", label: () => t("reference-data_formula_040"),
    formula: "1 ampere = 1 coulomb/second", formulaLabel: () => t("reference-data_ftext_005"),
    note: "AP Chemistry unit conversion for current.", noteLabel: () => t("reference-data_fnote_040"),
  },
  {
    id: "energy-frequency",
    subject: "chemistry",
    name: "Energy of a photon", label: () => t("reference-data_formula_041"),
    formula: "E = hν",
    note: "h is Planck's constant; nu is frequency.", noteLabel: () => t("reference-data_fnote_041"),
  },
  {
    id: "light-wave",
    subject: "chemistry",
    name: "Speed of light", label: () => t("reference-data_formula_042"),
    formula: "c = λν",
    note: "c is the speed of light; lambda is wavelength and nu is frequency.", noteLabel: () => t("reference-data_fnote_042"),
  },
  {
    id: "coulomb-law",
    subject: "chemistry",
    name: "Coulombic force", label: () => t("reference-data_formula_043"),
    formula: "F_coulombic ∝ q1 q2 / r^2",
    note: "Proportional to the product of the charges and inversely proportional to the square of their separation.", noteLabel: () => t("reference-data_fnote_043"),
  },
  {
    id: "combined-gas-law",
    subject: "chemistry",
    name: "Combined gas law", label: () => t("reference-data_formula_044"),
    formula: "P1 V1 / T1 = P2 V2 / T2",
    note: "For a fixed amount of gas.", noteLabel: () => t("reference-data_fnote_044"),
  },
  {
    id: "ideal-gas-law",
    subject: "chemistry",
    name: "Ideal gas law", label: () => t("reference-data_formula_045"),
    formula: "P V = n R T",
    note: "Use R = 8.314 J/(mol K) or 0.08206 L atm/(mol K); T is kelvin.", noteLabel: () => t("reference-data_fnote_045"),
  },
  {
    id: "mole-fraction",
    subject: "chemistry",
    name: "Mole fraction and partial pressure", label: () => t("reference-data_formula_046"),
    formula: "P_A = P_total X_A",
    note: "X_A = moles A / total moles.", noteLabel: () => t("reference-data_fnote_046"),
  },
  {
    id: "partial-pressures",
    subject: "chemistry",
    name: "Dalton's law of partial pressures", label: () => t("reference-data_formula_047"),
    formula: "P_total = P_A + P_B + P_C + ...",
    note: "For a mixture of nonreacting gases.", noteLabel: () => t("reference-data_fnote_047"),
  },
  {
    id: "moles-from-mass",
    subject: "chemistry",
    name: "Moles from mass", label: () => t("reference-data_formula_048"),
    formula: "n = m / M",
    note: "m is mass in grams and M is molar mass in g/mol.", noteLabel: () => t("reference-data_fnote_048"),
  },
  {
    id: "density",
    subject: "chemistry",
    name: "Density", label: () => t("reference-data_formula_049"),
    formula: "D = m / V",
    note: "Common units are g/mL or g/cm^3 for liquids and solids.", noteLabel: () => t("reference-data_fnote_049"),
  },
  {
    id: "kinetic-energy-chemistry",
    subject: "chemistry",
    name: "Kinetic energy", label: () => t("reference-data_formula_050"),
    formula: "KE = (1/2) m v^2",
    note: "For a particle of mass m moving at speed v.", noteLabel: () => t("reference-data_fnote_050"),
  },
  {
    id: "molarity",
    subject: "chemistry",
    name: "Molarity", label: () => t("reference-data_formula_051"),
    formula: "M = n_solute / L_solution", formulaLabel: () => t("reference-data_ftext_006"),
    note: "Moles of solute per litre of solution.", noteLabel: () => t("reference-data_fnote_051"),
  },
  {
    id: "beer-lambert",
    subject: "chemistry",
    name: "Beer-Lambert law", label: () => t("reference-data_formula_052"),
    formula: "A = εbc",
    note: "epsilon is molar absorptivity, b is path length and c is concentration.", noteLabel: () => t("reference-data_fnote_052"),
  },
  {
    id: "zero-order-integrated",
    subject: "chemistry",
    name: "Zero-order integrated rate law", label: () => t("reference-data_formula_053"),
    formula: "[A]_t - [A]_0 = -k t",
    note: "k is the rate constant and t is time.", noteLabel: () => t("reference-data_fnote_053"),
  },
  {
    id: "first-order-integrated",
    subject: "chemistry",
    name: "First-order integrated rate law", label: () => t("reference-data_formula_054"),
    formula: "ln[A]_t - ln[A]_0 = -k t",
    note: "A plot of ln[A] against time is linear with slope -k.", noteLabel: () => t("reference-data_fnote_054"),
  },
  {
    id: "second-order-integrated",
    subject: "chemistry",
    name: "Second-order integrated rate law", label: () => t("reference-data_formula_055"),
    formula: "1 / [A]_t - 1 / [A]_0 = k t",
    note: "A plot of 1/[A] against time is linear with slope k.", noteLabel: () => t("reference-data_fnote_055"),
  },
  {
    id: "first-order-half-life",
    subject: "chemistry",
    name: "First-order half-life", label: () => t("reference-data_formula_056"),
    formula: "t_1/2 = 0.693 / k",
    note: "The half-life of a first-order reaction is independent of concentration.", noteLabel: () => t("reference-data_fnote_056"),
  },
  {
    id: "equilibrium-kc",
    subject: "chemistry",
    name: "Equilibrium constant Kc", label: () => t("reference-data_formula_057"),
    formula: "K_c = [C]^c [D]^d / ([A]^a [B]^b)",
    note: "For a A + b B <-> c C + d D, using molar concentrations.", noteLabel: () => t("reference-data_fnote_057"),
  },
  {
    id: "equilibrium-kp",
    subject: "chemistry",
    name: "Equilibrium constant Kp", label: () => t("reference-data_formula_058"),
    formula: "K_p = (P_C)^c (P_D)^d / ((P_A)^a (P_B)^b)",
    note: "The same reaction written with gas partial pressures.", noteLabel: () => t("reference-data_fnote_058"),
  },
  {
    id: "water-ion-product",
    subject: "chemistry",
    name: "Ion-product constant for water", label: () => t("reference-data_formula_059"),
    formula: "K_w = [H3O+][OH-] = 1.0 x 10^-14 at 25 °C", formulaLabel: () => t("reference-data_ftext_007"),
    note: "At 25 °C, K_w is 1.0 x 10^-14.", noteLabel: () => t("reference-data_fnote_059"),
  },
  {
    id: "pkw",
    subject: "chemistry",
    name: "pKw and pH plus pOH", label: () => t("reference-data_formula_060"),
    formula: "pK_w = 14 = pH + pOH at 25 °C", formulaLabel: () => t("reference-data_ftext_008"),
    note: "At 25 °C, pH + pOH = 14.", noteLabel: () => t("reference-data_fnote_060"),
  },
  {
    id: "ph",
    subject: "chemistry",
    name: "pH", label: () => t("reference-data_formula_061"),
    formula: "pH = -log[H3O+]",
    note: "At 25 °C, pH + pOH = 14.", noteLabel: () => t("reference-data_fnote_061"),
  },
  {
    id: "poh",
    subject: "chemistry",
    name: "pOH", label: () => t("reference-data_formula_062"),
    formula: "pOH = -log[OH-]",
    note: "At 25 °C, pH + pOH = 14.", noteLabel: () => t("reference-data_fnote_062"),
  },
  {
    id: "ka",
    subject: "chemistry",
    name: "Acid dissociation constant", label: () => t("reference-data_formula_063"),
    formula: "K_a = [H3O+][A-] / [HA]",
    note: "For the dissociation of a weak acid HA.", noteLabel: () => t("reference-data_fnote_063"),
  },
  {
    id: "kb",
    subject: "chemistry",
    name: "Base dissociation constant", label: () => t("reference-data_formula_064"),
    formula: "K_b = [OH-][HB+] / [B]",
    note: "For the reaction of a weak base B with water.", noteLabel: () => t("reference-data_fnote_064"),
  },
  {
    id: "pka-pkb",
    subject: "chemistry",
    name: "pKa and pKb", label: () => t("reference-data_formula_065"),
    formula: "pK_a = -log K_a; pK_b = -log K_b",
    note: "The negative logarithm of the acid or base dissociation constant.", noteLabel: () => t("reference-data_fnote_065"),
  },
  {
    id: "kw-ka-kb",
    subject: "chemistry",
    name: "Ka, Kb and Kw", label: () => t("reference-data_formula_066"),
    formula: "K_w = K_a x K_b; pK_w = pK_a + pK_b",
    note: "For a conjugate acid-base pair at the same temperature.", noteLabel: () => t("reference-data_fnote_066"),
  },
  {
    id: "henderson-hasselbalch",
    subject: "chemistry",
    name: "Henderson-Hasselbalch", label: () => t("reference-data_formula_067"),
    formula: "pH = pK_a + log([A-] / [HA])",
    note: "For a buffer made from a weak acid and its conjugate base.", noteLabel: () => t("reference-data_fnote_067"),
  },
  {
    id: "calorimetry",
    subject: "chemistry",
    name: "Heat transferred", label: () => t("reference-data_formula_068"),
    formula: "q = m c ΔT",
    note: "c is specific heat capacity and deltaT is the temperature change.", noteLabel: () => t("reference-data_fnote_068"),
  },
  {
    id: "enthalpy-of-reaction",
    subject: "chemistry",
    name: "Standard enthalpy of reaction", label: () => t("reference-data_formula_069"),
    formula: "ΔH°_reaction = Σ ΔH°_f products - Σ ΔH°_f reactants", formulaLabel: () => t("reference-data_ftext_009"),
    note: "Use standard enthalpies of formation.", noteLabel: () => t("reference-data_fnote_069"),
  },
  {
    id: "entropy-of-reaction",
    subject: "chemistry",
    name: "Standard entropy of reaction", label: () => t("reference-data_formula_070"),
    formula: "ΔS°_reaction = Σ S° products - Σ S° reactants", formulaLabel: () => t("reference-data_ftext_010"),
    note: "Use standard entropies.", noteLabel: () => t("reference-data_fnote_070"),
  },
  {
    id: "gibbs-of-reaction",
    subject: "chemistry",
    name: "Standard Gibbs free energy of reaction", label: () => t("reference-data_formula_071"),
    formula: "ΔG°_reaction = Σ ΔG°_f products - Σ ΔG°_f reactants", formulaLabel: () => t("reference-data_ftext_011"),
    note: "Use standard Gibbs free energies of formation.", noteLabel: () => t("reference-data_fnote_071"),
  },
  {
    id: "gibbs-temperature",
    subject: "chemistry",
    name: "Gibbs free energy and temperature", label: () => t("reference-data_formula_072"),
    formula: "ΔG° = ΔH° - T ΔS°",
    note: "T is the temperature in kelvin.", noteLabel: () => t("reference-data_fnote_072"),
  },
  {
    id: "gibbs-equilibrium",
    subject: "chemistry",
    name: "Gibbs free energy and K", label: () => t("reference-data_formula_073"),
    formula: "ΔG° = -R T ln K",
    note: "R is the gas constant and K is the equilibrium constant.", noteLabel: () => t("reference-data_fnote_073"),
  },
  {
    id: "gibbs-electrochemical",
    subject: "chemistry",
    name: "Gibbs free energy and cell potential", label: () => t("reference-data_formula_074"),
    formula: "ΔG° = -n F E°",
    note: "n is moles of electrons, F is Faraday's constant and E° is standard potential.", noteLabel: () => t("reference-data_fnote_074"),
  },
  {
    id: "current",
    subject: "chemistry",
    name: "Current", label: () => t("reference-data_formula_075"),
    formula: "I = q / t",
    note: "Current in amperes, charge in coulombs and time in seconds.", noteLabel: () => t("reference-data_fnote_075"),
  },
  {
    id: "nernst",
    subject: "chemistry",
    name: "Nernst equation", label: () => t("reference-data_formula_076"),
    formula: "E_cell = E°_cell - (R T / n F) ln Q",
    note: "Q is the reaction quotient.", noteLabel: () => t("reference-data_fnote_076"),
  },
  {
    id: "percent-yield",
    subject: "chemistry",
    name: "Percent yield", label: () => t("reference-data_formula_077"),
    formula: "% yield = (actual / theoretical) x 100", formulaLabel: () => t("reference-data_ftext_012"),
    note: "Both masses must be in the same unit.", noteLabel: () => t("reference-data_fnote_077"),
  },
  {
    id: "percent-composition",
    subject: "chemistry",
    name: "Percent composition", label: () => t("reference-data_formula_078"),
    formula: "% element = (mass of element / molar mass) x 100", formulaLabel: () => t("reference-data_ftext_013"),
    note: "The mass of the element is taken from one mole of the compound.", noteLabel: () => t("reference-data_fnote_078"),
  },
  {
    id: "dilution",
    subject: "chemistry",
    name: "Dilution", label: () => t("reference-data_formula_079"),
    formula: "M1 V1 = M2 V2",
    note: "Moles of solute stay the same when a solution is diluted.", noteLabel: () => t("reference-data_fnote_079"),
  },

  // ------------------------------------------------------------ biology
  {
    id: "hardy-weinberg",
    subject: "biology",
    name: "Hardy-Weinberg equilibrium", label: () => t("reference-data_formula_080"),
    formula: "p^2 + 2pq + q^2 = 1",
    note: "p + q = 1; p^2 and q^2 are homozygote frequencies.", noteLabel: () => t("reference-data_fnote_080"),
  },
  {
    id: "magnification",
    subject: "biology",
    name: "Magnification", label: () => t("reference-data_formula_081"),
    formula: "magnification = image size / actual size", formulaLabel: () => t("reference-data_ftext_014"),
    note: "Keep image and actual size in the same unit.", noteLabel: () => t("reference-data_fnote_081"),
  },
  {
    id: "surface-area-volume",
    subject: "biology",
    name: "Surface area to volume ratio", label: () => t("reference-data_formula_082"),
    formula: "ratio = surface area / volume", formulaLabel: () => t("reference-data_ftext_015"),
    note: "Smaller cells generally have a larger ratio.", noteLabel: () => t("reference-data_fnote_082"),
  },
  {
    id: "maple-aneurysm",
    subject: "biology",
    name: "Cardiac output", label: () => t("reference-data_formula_083"),
    formula: "CO = heart rate x stroke volume", formulaLabel: () => t("reference-data_ftext_016"),
    note: "Heart rate in beats per minute and stroke volume in litres per beat.", noteLabel: () => t("reference-data_fnote_083"),
  },
  {
    id: "water-potential",
    subject: "biology",
    name: "Water potential", label: () => t("reference-data_formula_084"),
    formula: "psi = psi_s + psi_p",
    note: "psi_s is solute potential and psi_p is pressure potential.", noteLabel: () => t("reference-data_fnote_084"),
  },
];

const CONSTANTS = [
  { id: "speed-of-light", symbol: "c", name: "Speed of light in vacuum", label: () => t("reference-data_constant_01"), value: "2.998 x 10^8", unit: "m/s" },
  { id: "gravity", symbol: "g", name: "Standard gravity", label: () => t("reference-data_constant_02"), value: "9.807", unit: "m/s^2" },
  { id: "gravitational-constant", symbol: "G", name: "Gravitational constant", label: () => t("reference-data_constant_03"), value: "6.674 x 10^-11", unit: "N m^2/kg^2" },
  { id: "planck", symbol: "h", name: "Planck constant", label: () => t("reference-data_constant_04"), value: "6.626 x 10^-34", unit: "J s" },
  { id: "avogadro", symbol: "N_A", name: "Avogadro constant", label: () => t("reference-data_constant_05"), value: "6.022 x 10^23", unit: "1/mol" },
  { id: "gas-constant", symbol: "R", name: "Ideal gas constant", label: () => t("reference-data_constant_06"), value: "8.314", unit: "J/(mol K)" },
  { id: "gas-constant-atm", symbol: "R", name: "Ideal gas constant (L atm)", label: () => t("reference-data_constant_07"), value: "0.08206", unit: "L atm/(mol K)" },
  { id: "boltzmann", symbol: "k_B", name: "Boltzmann constant", label: () => t("reference-data_constant_08"), value: "1.381 x 10^-23", unit: "J/K" },
  { id: "electron-charge", symbol: "e", name: "Elementary charge", label: () => t("reference-data_constant_09"), value: "1.602 x 10^-19", unit: "C" },
  { id: "electron-mass", symbol: "m_e", name: "Electron mass", label: () => t("reference-data_constant_10"), value: "9.109 x 10^-31", unit: "kg" },
  { id: "proton-mass", symbol: "m_p", name: "Proton mass", label: () => t("reference-data_constant_11"), value: "1.673 x 10^-27", unit: "kg" },
  { id: "standard-atmosphere", symbol: "atm", name: "Standard atmosphere", label: () => t("reference-data_constant_12"), value: "101325", unit: "Pa" },
  { id: "celsius-zero", symbol: "0 °C", name: "Celsius zero in kelvin", label: () => t("reference-data_constant_13"), value: "273.15", unit: "K" },
  { id: "faraday", symbol: "F", name: "Faraday's constant", label: () => t("reference-data_constant_14"), value: "96,485", unit: "C/mol e-" },
  { id: "molar-volume-stp", symbol: "V_m", name: "Molar volume of an ideal gas at STP", label: () => t("reference-data_constant_15"), value: "22.4", unit: "L/mol" },
  { id: "water-ion-product", symbol: "K_w", name: "Ion-product constant for water", label: () => t("reference-data_constant_16"), value: "1.0 x 10^-14", unit: "at 25 °C", unitLabel: () => t("reference-data_constant_unit_temp") },
  { id: "stp-temperature", symbol: "T_STP", name: "Standard temperature", label: () => t("reference-data_constant_17"), value: "273.15", unit: "K" },
  { id: "stp-pressure", symbol: "P_STP", name: "Standard pressure", label: () => t("reference-data_constant_18"), value: "1.0", unit: "atm" },
  { id: "earth-mass", symbol: "M_E", name: "Earth mass", label: () => t("reference-data_constant_19"), value: "5.972 x 10^24", unit: "kg" },
  { id: "earth-radius", symbol: "R_E", name: "Earth mean radius", label: () => t("reference-data_constant_20"), value: "6.371 x 10^6", unit: "m" },
];

const UNIT_CATEGORIES = [
  {
    id: "length",
    label: () => t("reference-data_0006"),
    units: [
      { id: "mm", label: () => t("reference-data_0007"), factor: 0.001 },
      { id: "cm", label: () => t("reference-data_0008"), factor: 0.01 },
      { id: "m", label: () => t("reference-data_0009"), factor: 1 },
      { id: "km", label: () => t("reference-data_0010"), factor: 1000 },
      { id: "in", label: () => t("reference-data_0011"), factor: 0.0254 },
      { id: "ft", label: () => t("reference-data_0012"), factor: 0.3048 },
      { id: "yd", label: () => t("reference-data_0013"), factor: 0.9144 },
      { id: "mi", label: () => t("reference-data_0014"), factor: 1609.344 },
    ],
  },
  {
    id: "mass",
    label: () => t("reference-data_0015"),
    units: [
      { id: "mg", label: () => t("reference-data_0016"), factor: 0.000001 },
      { id: "g", label: () => t("reference-data_0017"), factor: 0.001 },
      { id: "kg", label: () => t("reference-data_0018"), factor: 1 },
      { id: "oz", label: () => t("reference-data_0019"), factor: 0.028349523125 },
      { id: "lb", label: () => t("reference-data_0020"), factor: 0.45359237 },
      { id: "t", label: () => t("reference-data_0021"), factor: 1000 },
    ],
  },
  {
    id: "volume",
    label: () => t("reference-data_0022"),
    units: [
      { id: "ml", label: () => t("reference-data_0023"), factor: 0.001 },
      { id: "l", label: () => t("reference-data_0024"), factor: 1 },
      { id: "m3", label: () => t("reference-data_0025"), factor: 1000 },
      { id: "tsp", label: () => t("reference-data_0026"), factor: 0.00492892159375 },
      { id: "tbsp", label: () => t("reference-data_0027"), factor: 0.01478676478125 },
      { id: "floz", label: () => t("reference-data_0028"), factor: 0.0295735295625 },
      { id: "cup", label: () => t("reference-data_0029"), factor: 0.2365882365 },
      { id: "pt", label: () => t("reference-data_0030"), factor: 0.473176473 },
      { id: "qt", label: () => t("reference-data_0031"), factor: 0.946352946 },
      { id: "gal", label: () => t("reference-data_0032"), factor: 3.785411784 },
    ],
  },
  {
    id: "temperature",
    label: () => t("reference-data_0033"),
    units: [
      { id: "c", label: () => t("reference-data_0034") },
      { id: "f", label: () => t("reference-data_0035") },
      { id: "k", label: () => t("reference-data_0036") },
    ],
  },
  {
    id: "time",
    label: () => t("reference-data_0037"),
    units: [
      { id: "ms", label: () => t("reference-data_0038"), factor: 0.001 },
      { id: "s", label: () => t("reference-data_0039"), factor: 1 },
      { id: "min", label: () => t("reference-data_0040"), factor: 60 },
      { id: "h", label: () => t("reference-data_0041"), factor: 3600 },
      { id: "day", label: () => t("reference-data_0042"), factor: 86400 },
    ],
  },
  {
    id: "speed",
    label: () => t("reference-data_0043"),
    units: [
      { id: "mps", label: () => t("reference-data_0044"), factor: 1 },
      { id: "kmh", label: () => t("reference-data_0045"), factor: 0.2777777777777778 },
      { id: "mph", label: () => t("reference-data_0046"), factor: 0.44704 },
      { id: "knot", label: () => t("reference-data_0047"), factor: 0.5144444444444445 },
    ],
  },
  {
    id: "energy",
    label: () => t("reference-data_0048"),
    units: [
      { id: "j", label: () => t("reference-data_0049"), factor: 1 },
      { id: "kj", label: () => t("reference-data_0050"), factor: 1000 },
      { id: "cal", label: () => t("reference-data_0051"), factor: 4.184 },
      { id: "kcal", label: () => t("reference-data_0052"), factor: 4184 },
      { id: "wh", label: () => t("reference-data_0053"), factor: 3600 },
      { id: "kwh", label: () => t("reference-data_0054"), factor: 3600000 },
    ],
  },
  {
    id: "pressure",
    label: () => t("reference-data_0055"),
    units: [
      { id: "pa", label: () => t("reference-data_0056"), factor: 1 },
      { id: "kpa", label: () => t("reference-data_0057"), factor: 1000 },
      { id: "bar", label: () => t("reference-data_0058"), factor: 100000 },
      { id: "atm", label: () => t("reference-data_0059"), factor: 101325 },
      { id: "psi", label: () => t("reference-data_0060"), factor: 6894.757293168 },
      { id: "mmhg", label: () => t("reference-data_0061"), factor: 133.322368421 },
      { id: "torr", label: () => t("reference-data_0062"), factor: 133.322368421 },
    ],
  },
  {
    id: "angle",
    label: () => t("reference-data_0063"),
    units: [
      { id: "deg", label: () => t("reference-data_0064"), factor: 1 },
      { id: "rad", label: () => t("reference-data_0065"), factor: 57.29577951308232 },
      { id: "grad", label: () => t("reference-data_0066"), factor: 0.9 },
      { id: "turn", label: () => t("reference-data_0067"), factor: 360 },
    ],
  },
  {
    id: "data",
    label: () => t("reference-data_0068"),
    units: [
      { id: "b", label: () => t("reference-data_0069"), factor: 1 },
      { id: "kb", label: () => t("reference-data_0070"), factor: 1000 },
      { id: "kib", label: () => t("reference-data_0071"), factor: 1024 },
      { id: "mb", label: () => t("reference-data_0072"), factor: 1000000 },
      { id: "mib", label: () => t("reference-data_0073"), factor: 1048576 },
      { id: "gb", label: () => t("reference-data_0074"), factor: 1000000000 },
      { id: "gib", label: () => t("reference-data_0075"), factor: 1073741824 },
    ],
  },
];

function unitCategory(id) {
  return UNIT_CATEGORIES.find((category) => category.id === id) || null;
}

function unitIn(category, id) {
  return category ? category.units.find((u) => u.id === id) || null : null;
}

function unitLabel(categoryId, unitId) {
  const category = unitCategory(categoryId);
  const unit = unitIn(category, unitId);
  if (!unit) return "";
  return typeof unit.label === "function" ? unit.label() : String(unit.label);
}

function defaultUnits(categoryId) {
  const category = unitCategory(categoryId);
  if (!category) return [null, null];
  return [category.units[0].id, (category.units[1] || category.units[0]).id];
}

function temperatureToKelvin(value, unit) {
  if (unit === "c") return value + 273.15;
  if (unit === "f") return (value - 32) * (5 / 9) + 273.15;
  if (unit === "k") return value;
  return null;
}

function temperatureFromKelvin(value, unit) {
  if (unit === "c") return value - 273.15;
  if (unit === "f") return (value - 273.15) * (9 / 5) + 32;
  if (unit === "k") return value;
  return null;
}

/**
 * Converts a value between two units in one category.
 * Returns null for an unknown category/unit or a non-finite result.
 */
function convertUnit(value, categoryId, fromId, toId) {
  const category = unitCategory(categoryId);
  const from = unitIn(category, fromId);
  const to = unitIn(category, toId);
  const n = Number(value);
  if (!category || !from || !to || !Number.isFinite(n)) return null;
  if (category.id === "temperature") {
    const kelvin = temperatureToKelvin(n, from.id);
    if (kelvin === null) return null;
    const out = temperatureFromKelvin(kelvin, to.id);
    return Number.isFinite(out) ? out : null;
  }
  const out = (n * from.factor) / to.factor;
  return Number.isFinite(out) ? out : null;
}

/** A compact display value without floating-point noise. */
function formatReferenceNumber(value, digits) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  if (n === 0) return "0";
  const places = Math.max(1, Math.min(12, Number(digits) || 6));
  const abs = Math.abs(n);
  if (abs >= 1000000000 || abs < 0.0001) return n.toExponential(Math.min(places, 8)).replace(/\+/, "");
  const rounded = Number(n.toPrecision(places));
  return String(rounded);
}

function normalizeText(value) {
  return String(value === undefined || value === null ? "" : value)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Formulas in a subject (or all subjects) matching a free-text query. */
/** Translated subject name for a subject id (render-time, so it follows the language). */
function subjectLabel(id) {
  if (id === "math") return t("reference-data_0002");
  if (id === "physics") return t("reference-data_0003");
  if (id === "chemistry") return t("reference-data_0004");
  if (id === "biology") return t("reference-data_0005");
  if (id === "all") return t("reference-data_0001");
  return id;
}

function searchFormulas(query, subject) {
  const q = normalizeText(query);
  const wanted = normalizeText(subject);
  return FORMULAS.filter((item) => {
    if (wanted && wanted !== "all" && normalizeText(item.subject) !== wanted) return false;
    if (!q) return true;
    return [item.name, item.label(), item.formula, typeof item.formulaLabel === "function" ? item.formulaLabel() : "", item.note, typeof item.noteLabel === "function" ? item.noteLabel() : "", item.subject, subjectLabel(item.subject), item.id].some((part) => normalizeText(part).includes(q));
  });
}

/** Constants matching a free-text query. */
function searchConstants(query) {
  const q = normalizeText(query);
  if (!q) return CONSTANTS.slice();
  return CONSTANTS.filter((item) =>
    [item.symbol, item.name, item.label(), item.value, item.unit, typeof item.unitLabel === "function" ? item.unitLabel() : ""].some((part) => normalizeText(part).includes(q))
  );
}

function mergeReferenceSettings(saved) {
  const src = saved && typeof saved === "object" ? saved : {};
  const subject = String(src.defaultSubject || "all");
  return {
    enabled: src.enabled !== false,
    hideDuringTests: src.hideDuringTests !== false,
    hideCalculatorDuringTests: src.hideCalculatorDuringTests !== false,
    calculator: src.calculator !== false,
    complexCalculator: src.complexCalculator === true,
    matrix: src.matrix && typeof src.matrix === "object" ? src.matrix : undefined,
    threeD: src.threeD && typeof src.threeD === "object" ? src.threeD : undefined,
    vectorField: src.vectorField && typeof src.vectorField === "object" ? src.vectorField : undefined,
    defaultSubject: REFERENCE_SUBJECTS.some((s) => s.id === subject) ? subject : "all",
  };
}

module.exports = {
  CONSTANTS,
  DEFAULT_REFERENCE_SETTINGS,
  FORMULAS,
  REFERENCE_SUBJECTS,
  UNIT_CATEGORIES,
  convertUnit,
  defaultUnits,
  formatReferenceNumber,
  mergeReferenceSettings,
  searchConstants,
  searchFormulas,
  subjectLabel,
  unitCategory,
  unitLabel,
};
