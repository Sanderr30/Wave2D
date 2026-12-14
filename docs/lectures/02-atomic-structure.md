# Atomic Structure and Quantum Numbers

> English translation of §5 *"Строение атома"* (pp. 13–14) and §7 *"Квантовые числа"* (pp. 21–26) from the ITMO conspect *"Physical foundations of computer and network technologies"* (lectures by A. A. Zinchik).
> Source: <https://pelmesh619.github.io/itmo_conspects/conspects/physics3/physics3_superconspect.pdf>
>
> These two sections are the physics background for the lecture plan **"Atomic structure and hybridization (CH₄)"**. Hybridization itself is not part of the conspect and is added on top of it.

# Part I. Atomic structure (conspect §5)

## Thomson's model

At the end of the 19th century the electron was discovered. The electron has a negative charge, but since the atom as a whole is neutral, the nucleus must be positive. In 1903 **Thomson's model** appeared, which assumed that electrons sit inside a positively charged atom, like raisins in a cake.

According to Thomson's estimates, the size of an atom is about $10^{-10}$ m.

## Rutherford's experiment

Rutherford then performed the following experiment: alpha particles were accelerated at a thin gold foil and then deflected onto a screen. Alpha particles were detected behind the foil, slightly to the side, and also opposite the foil.

Thomson's model claimed that the charge of the atom was spread uniformly, so it would not be strong enough to deflect an alpha particle by a large angle. Therefore Thomson's model turned out to be wrong.

Then **Rutherford's model** appeared: at the centre of the atom there is a nucleus containing all the positive charge, and electrons orbit around the nucleus.

But a contradiction arises: charged electrons, while orbiting, create an alternating magnetic field and carry away energy, so the speed of the electrons must decrease — and the atom must cease to exist.

## Bohr's postulates

Niels Bohr then put forward the hypothesis that on some orbits electrons do not radiate energy. It is remarkable that the angular momentum $L=mvr$ has the same dimension as Planck's constant $h$.

Bohr assumed that if the angular momentum is

$$
L = n\hbar,\qquad n\in\mathbb{N},
$$

then the orbit is considered stable (stationary).

After that Niels Bohr formulated his postulates.

**Bohr's first postulate:** an atomic system can only be in special stationary states. Each stationary state corresponds to a definite energy $E_n$.

The choice of the radii of stationary orbits obeys the quantization condition for the electron's angular momentum: in stationary states the angular momentum $L=mvr$ of the electron takes discrete values.

**Bohr's second postulate:** the emission (or absorption) of electromagnetic radiation by an atom occurs when the electron transitions from one state to another.

Then the energy of the emitted photon equals the difference of the energies of the two stationary states:

$$
\varepsilon = h\nu = E_n - E_m.
$$

When absorbing, the electron moves to a higher state with greater energy; when emitting, it moves to a lower state with smaller energy.

## Radii and energies of the orbits

By Newton's second law,

$$
F = ma = \frac{mv^2}{r} = \frac{kZe^2}{r^2} = \frac{\hbar^2 n^2}{m r^3}
$$

— this is the quantization of the orbits.

The radius of an orbit is calculated as

$$
r_n = \frac{\hbar^2 n^2}{kZme^2},
$$

where $Z$ is the atomic number.

For hydrogen the radius of the first orbit is

$$
r_1 = \frac{\hbar^2}{ke^2m} = 0.529\ \text{Å} = 52.9\ \text{pm}
$$

(the conspect prints "0.529 nm" — that is off by a factor of ten).

Then, knowing the radius of the first orbit, the other orbits can be found from

$$
r_n = n^2 r_1.
$$

The total energy of the electron in stationary orbits is the sum of kinetic and potential energy:

$$
E = \frac{mv^2}{2} - \frac{kZe^2}{r}.
$$

The potential energy of the electron's attraction to the nucleus is less than zero. The total energy can also be written as

$$
E = -\frac{k^2 Z^2 e^4 m}{2\hbar^2 n^2}.
$$

The **ground state** of the electron is the state with $n=1$:

$$
E = -\frac{k^2 Z^2 m e^4}{2\hbar^2} = -13.6\ \text{eV}.
$$

All states except the ground state are called **excited**. The lifetime in them is limited and equals about $10^{-8}$ s (the conspect prints $10^8$ s, missing the minus sign).

At $E=0$ the atom is **ionized**: the electron leaves the atom and becomes free. Ionization requires supplying the energy

$$
E_i = 0 - E_1
$$

(for hydrogen, 13.6 eV).

## Spectral series

Bohr's theory gave quantitative agreement with experiment for the frequencies emitted by hydrogen. The emission frequencies form **series**, in which the electron moves from level $n$ to level $m$ ($n>m$):

$$
\nu = \frac{k^2 Z^2 e^4 m_e}{4\pi\hbar^3}\left(\frac{1}{m^2} - \frac{1}{n^2}\right).
$$

Hence

$$
Rc = \frac{m_e k^2 e^4}{4\pi\hbar^3},
\qquad
R = \frac{Rc}{c}
$$

— the **Rydberg constant**.

Then

$$
\frac{1}{\lambda} = RZ^2\left(\frac{1}{m^2} - \frac{1}{n^2}\right)
$$

— the **Rydberg formula**.

The emission of photons from the first series, the **Lyman series**, was discovered in 1906. The frequencies of this series belong to the ultraviolet region.

The **Balmer series** was discovered in 1885; the emission of such photons belongs to the visible region of the spectrum. The **Paschen series** was discovered in 1908; the emission of such photons belongs to the infrared region of the spectrum.

## The Franck–Hertz experiment

Proof of the existence of discrete energy levels in atoms was provided by the **Franck–Hertz experiment**.

In this experiment, electrons travelled from the cathode to the anode through a bulb containing mercury vapour. Mercury is a heavy atom, but its vapour can be obtained at room temperature. According to classical ideas, the current–voltage characteristic should have been linear, but in reality local maxima were found on the curve.

The reason is that at a certain voltage between the anode and the cathode, electrons colliding with mercury transferred exactly enough energy to make the electrons in mercury atoms transition from one state to another, emitting ultraviolet light.

## Achievements and limitations of Bohr's theory

Bohr's theory:

- built a quantitative theory of the spectrum of the hydrogen atom;
- brought theoretically calculated frequencies into agreement with experimental values;
- made it possible to draw qualitative conclusions about hydrogen-like atoms.

However, Bohr's theory has shortcomings:

- it did not succeed in creating a quantitative theory of hydrogen-like atoms;
- it is not a consistently classical theory (the electron is a classical particle, but its energy is quantized);
- it is not a consistently quantum theory (the electron moves along circular orbits, but the concept of a trajectory is not applicable to a quantum particle).

# Part II. Quantum numbers (conspect §7)

## Angular momentum operator

Consider the nucleus of a hydrogen atom and an electron. The operator of angular momentum in quantum mechanics looks like this:

$$
\hat{\vec L} = [\hat{\vec r}\times\hat{\vec p}] =
\begin{vmatrix}
\vec e_x & \vec e_y & \vec e_z\\
x & y & z\\
-i\hbar\dfrac{\partial}{\partial x} & -i\hbar\dfrac{\partial}{\partial y} & -i\hbar\dfrac{\partial}{\partial z}
\end{vmatrix}.
$$

Working with angular momentum in a Cartesian rectangular coordinate system is inconvenient, so the coordinates are transformed to a spherical system:

$$
\begin{cases}
x = r\sin\theta\cos\varphi,\\
y = r\sin\theta\sin\varphi,\\
z = r\cos\theta.
\end{cases}
$$

Then

$$
\hat L_x = -i\hbar\left(\sin\varphi\frac{\partial}{\partial\theta} + \cot\theta\cos\varphi\frac{\partial}{\partial\varphi}\right),
$$

$$
\hat L_y = -i\hbar\left(\cos\varphi\frac{\partial}{\partial\theta} - \cot\theta\sin\varphi\frac{\partial}{\partial\varphi}\right),
$$

$$
\hat L_z = -i\hbar\frac{\partial}{\partial\varphi}.
$$

From this,

$$
\hat{\vec L}^2 = -\hbar^2\nabla^2_{\theta,\varphi}
= -\hbar^2\left[
\frac{1}{\sin\theta}\frac{\partial}{\partial\theta}\left(\sin\theta\frac{\partial}{\partial\theta}\right)
+ \frac{1}{\sin^2\theta}\frac{\partial^2}{\partial\varphi^2}
\right].
$$

## The Schrödinger equation in spherical coordinates

Now let us write the stationary Schrödinger equation:

$$
-\frac{\hbar^2}{2m}\nabla^2\psi(r) - \frac{e^2}{4\pi\varepsilon_0 r}\psi(r) = E\psi(r).
$$

The nucleus has central symmetry, so the potential is

$$
U(r) = \frac{e^2}{4\pi\varepsilon_0 r},
$$

and the wave function may depend only on $r$.

The Laplace operator in spherical coordinates is

$$
\nabla^2 =
\frac{1}{r^2}\frac{\partial}{\partial r}\left(r^2\frac{\partial}{\partial r}\right)
+ \frac{1}{r^2\sin\theta}\frac{\partial}{\partial\theta}\left(\sin\theta\frac{\partial}{\partial\theta}\right)
+ \frac{1}{r^2\sin^2\theta}\frac{\partial^2}{\partial\varphi^2}.
$$

We look for solutions in the form

$$
\psi(r,\theta,\varphi) = R(r)\,Y(\theta,\varphi).
$$

Substituting this into the equation gives

$$
-\frac{\hbar^2}{2m}\left[
\frac{1}{r^2}\frac{\partial}{\partial r}\left(r^2\frac{\partial}{\partial r}\right)
+ \frac{1}{r^2\sin\theta}\frac{\partial}{\partial\theta}\left(\sin\theta\frac{\partial}{\partial\theta}\right)
+ \frac{1}{r^2\sin^2\theta}\frac{\partial^2}{\partial\varphi^2}
\right]\psi
- \frac{e^2}{4\pi\varepsilon_0 r}\psi = E\psi.
$$

After substituting $\psi=RY$ and dividing, the equation splits into two parts: one depending on the radius, the other on the angles:

$$
\left(\frac{r}{R}\frac{\partial^2}{\partial r^2}(rR) + \frac{2mr^2}{\hbar^2}\left(E + \frac{e^2}{4\pi\varepsilon_0 r}\right)\right)
+ \frac{1}{Y}\left(\frac{1}{\sin\theta}\frac{\partial}{\partial\theta}\left(\sin\theta\frac{\partial Y}{\partial\theta}\right) + \frac{1}{\sin^2\theta}\frac{\partial^2 Y}{\partial\varphi^2}\right) = 0.
$$

From this we obtain the relation between the radial and angular parts.

Let

$$
\frac{1}{\sin\theta}\frac{\partial}{\partial\theta}\left(\sin\theta\frac{\partial Y}{\partial\theta}\right)
+ \frac{1}{\sin^2\theta}\frac{\partial^2 Y}{\partial\varphi^2} = -l(l+1)Y
$$

(the expression $l(l+1)$ appears as a consequence of Legendre's equation). Then

$$
\hat L^2 Y = \hbar^2 l(l+1)Y.
$$

The operator $\hat L^2$ is linear, so $\hbar^2l(l+1)$ are the eigenvalues of the operator's matrix for the eigenfunctions $Y$, that is,

$$
L = \hbar\sqrt{l(l+1)}
$$

— the angular momentum of the electron is quantized, with $l = 0, 1, 2, \ldots$

Now let $Y(\theta,\varphi) = \Theta(\theta)\Phi(\varphi)$. Then

$$
\frac{1}{\Theta\sin\theta}\frac{d}{d\theta}\left(\sin\theta\frac{d\Theta}{d\theta}\right)
+ l(l+1)\sin^2\theta = -\frac{1}{\Phi}\frac{\partial^2\Phi}{\partial\varphi^2}.
$$

Let

$$
-\frac{1}{\Phi}\frac{\partial^2\Phi}{\partial\varphi^2} = m^2,
\qquad\text{or}\qquad
\frac{\partial^2\Phi}{\partial\varphi^2} = -m^2\Phi.
$$

The operator $-\dfrac{\hat L_z^2}{\hbar^2} = \dfrac{\partial^2}{\partial\varphi^2}$ is linear, so

$$
\hat L_z^2\Phi = \hbar^2 m^2\Phi,
$$

that is, $m^2$ are the eigenvalues and

$$
L_z = m\hbar,\qquad m\in\mathbb{Z}.
$$

Thus,

$$
L = \hbar\sqrt{l(l+1)},\qquad L_z = \hbar m.
$$

The numbers $l$ and $m$, together with $n$, are called **quantum numbers**.

Moreover, the operator $\hat L^2$ and the operator of the square of any projection commute. This means that, knowing two projections of the angular momentum and its magnitude, one can find the third projection.

## What this mathematics has to do with physics

For the hydrogen atom,

$$
U = -\frac{kZe^2}{r},
$$

where $Z=1$ is the nuclear charge and $k=9\cdot10^9$ is the electric constant.

The potential function describes a potential well. For it the Schrödinger equation is

$$
\Delta\psi + \frac{2m}{\hbar^2}\left(E + \frac{kZe^2}{r}\right)\psi = 0.
$$

Solving the Schrödinger equation in spherical coordinates shows that the eigenvalues of the electron's total energy $E$ and the eigenfunctions $\psi$ depend on integers.

The number $n$ is called the **principal quantum number**, $l$ the **orbital quantum number**, and $m$ the **magnetic quantum number**.

The energy is derived as

$$
E = -\frac{k^2 Z^2 e^4 m'}{2\hbar^2 n^2},
\qquad
m' = \frac{m_p m_e}{m_p + m_e},
$$

where $m'$ is the reduced mass.

- If $E=0$ for the electron, the electron has been torn away from the atom.
- If $E>0$, the electron is free: it flies past the nucleus and moves away.
- If $E<0$, the electron is bound to the nucleus.

If there are two electrons, each of them has its own $\psi$-function. For a molecule we get two nuclei and six potential functions — one for each interaction between the two nuclei and the two electrons.

Since $n$, $l$ and $m$ determine the wave function $\psi$ of the electron, they determine the probabilistic space of the electron in the atom.

Hence, for different $l$ and $m$ we obtain different shapes of **orbitals** — the probabilistic regions where the electrons are located.

## Orbitals and their labels

At the $n$-th level there are $n$ possible orbital numbers $l$ (from $0$ to $n-1$), and for each number $l$ there are $2l+1$ possible magnetic numbers $m$. From this it follows that at the $n$-th energy level there are $n^2$ orbitals.

Each group of lines was given a letter designation:

- for $l=0$, the **s** orbital — *sharp*;
- for $l=1$, the **p** orbital — *principal*;
- for $l=2$, the **d** orbital — *diffuse*;
- for $l=3$, the **f** orbital — *fundamental*.

These terms described the character of the spectral lines, not the orbitals themselves. The orbitals themselves are denoted by a combination of the principal quantum number and the letter, for example $3s$ — the orbital for $n=3$ and $l=0$.

As a result, the Schrödinger equation for hydrogen confirmed Bohr's model, with a correction for the reduced mass.

## Magnetic moment

Since the electron moves around the nucleus, it creates a current, and therefore a magnetic field. Consequently, the atom has a magnetic moment

$$
P_m = \frac{qvr}{2}.
$$

Then the relation

$$
\vec P_m = \frac{q}{2m}\vec L
$$

appears. For an electron,

$$
\mu_B = \frac{e\hbar}{2m_e} = 9.27\cdot10^{-24}\ \text{J/T}
$$

— the **Bohr magneton** (the conspect gives $9.23\cdot10^{-24}$).

Then, if $L_z = m\hbar$, we get

$$
P_{mz} = m\mu_B.
$$

The physical meaning of the magnetic quantum number manifests itself only when the atom is placed in a magnetic field.

## Experimental confirmation: the Stern–Gerlach experiment

The existence of the orbital and magnetic quantum numbers gives an even greater splitting of the energy levels.

In 1921 the **Stern–Gerlach experiments** were performed.

They showed that a beam of silver atoms passed through a non-uniform magnetic field appears on the screen as two symmetric spots. The reason is that the atom has an intrinsic magnetic moment which influenced the side on which it landed:

$$
\vec F = p_{mz}\frac{d\vec B}{dz}.
$$

Therefore, for a particle one introduces **spin** — a characteristic describing the intrinsic angular momentum of the particle, unrelated to its motion in space. Spin takes quantized values and can be oriented in a magnetic field only in certain ways.

For an electron the spin can be equal to $+\tfrac12$ or $-\tfrac12$.

Particles whose spin is half-integer ($\tfrac12, \tfrac32, \ldots$) are called **fermions**, and those whose spin is integer ($0, 1, 2, \ldots$) are called **bosons**.

The intrinsic mechanical angular momentum of the electron is

$$
L_s = \hbar\sqrt{s(s+1)} = \frac{\sqrt3}{2}\hbar,
$$

and its intrinsic magnetic moment is

$$
p_{ms} = \sqrt3\,\mu_B.
$$

## The Pauli exclusion principle

In one molecule, only atoms with electrons having different spins combine. This is because two electrons occupying the same atomic orbital cannot have identical quantum numbers — this rule is called the **Pauli exclusion principle**.

An external magnetic field singles out a direction in space, and the electron's spin can have only two projections onto the field direction.

This means that for each set of quantum numbers $n$, $l$ and $m$, at most two electrons can occupy a given orbital, and they must have opposite spins.

Therefore the noble gases (He, Ne, Ar, etc.) have completely filled electron shells: every orbital carries two electrons with opposite spins.

Such states are energetically stable, there are no lone electrons, and the atom cannot form a chemical bond, since it has nothing to exchange — there are no electrons that could enter into interaction.

In chemistry, the spin of an electron in a particular shell is denoted by an arrow. For example, helium has two electrons in the first s orbital, so its electron configuration is written as $1s^2$. For iron the electron configuration is written as $1s^2\,2s^2\,2p^6\,3s^2\,3p^6\,4s^2\,3d^6$.

## Total angular momentum and magnetism

The total angular momentum of the electron is the sum of the orbital angular momentum $\vec L$ and the spin angular momentum $\vec S$, and is called the **total angular momentum**:

$$
\vec J = \vec L + \vec S.
$$

Its magnitude is

$$
J = \hbar\sqrt{j(j+1)},
\qquad j = |l-s|,\ldots,l+s.
$$

When an inner shell is not filled while the outer one is being filled, the electrons have unbalanced spins and orbital angular momenta. This leads to the formation of the so-called magnetic moments, which add up to the macroscopic magnetic properties of a substance. It is precisely such elements as iron, cobalt and nickel that become strong magnets.

The number of quantum-accessible states at one energy level is determined by the formula

$$
2n^2,
$$

where $n$ is the principal quantum number. This accounts for all possible values of $l$, $m$, and the spin $s=\tfrac12$ for an electron.

## Level splitting and selection rules

Energy levels in an atom can split because of the interaction between spin and orbital angular momentum (**spin–orbit interaction**) or because of an external magnetic field, as in the **Zeeman experiment**. Zeeman placed a flame in which sodium salts were sprayed between the poles of a very strong magnet. He then observed the emission spectrum through a spectroscope. It was expected that the spectrum would not change — after all, classical physics at that time did not predict any influence of magnetism on the frequencies of light.

But Zeeman noticed that the spectral lines began to broaden, and as the field was increased the line split into several components. This became the first direct proof that atoms have a magnetic moment and that energy levels split in a magnetic field.

Some transitions between energy levels are forbidden by the laws of quantum mechanics. For example:

- transitions that do not satisfy the selection rule $\Delta l = \pm1$ (for the orbital quantum number);
- transitions that do not satisfy the change of the magnetic quantum number $\Delta m = 0, \pm1$;
- transitions in which the electron's spin changes (spin-forbidden transitions).

Such prohibitions determine the spectral lines of atoms, their intensity, and the possibility of using them in lasers, spectroscopy and quantum electronics.

---

*Translator's notes:*

- *The conspect gives the first Bohr radius as $0.529$ nm; the correct value is $0.529$ Å $=52.9$ pm, and the text above uses the correct one.*
- *The excited-state lifetime is printed as $10^8$ s in the conspect; the correct order is $10^{-8}$ s.*
- *The Bohr magneton is given as $9.23\cdot10^{-24}$; the accepted value is $9.274\cdot10^{-24}$ J/T.*
- *The Stern–Gerlach experiment is dated 1921 in the conspect; it was performed in 1922 (published 1922).*
- *Section headings, the split into Part I / Part II, and the bullet formatting were added for readability. The wording otherwise follows the source.*
