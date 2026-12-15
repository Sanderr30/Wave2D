# Atomic Structure and Quantum Numbers

> English study notes adapted from §5 *"Строение атома"* (pp. 13–14) and §7 *"Квантовые числа"* (pp. 21–26) from the ITMO conspect *"Physical foundations of computer and network technologies"* (lectures by A. A. Zinchik).
> Source: <https://pelmesh619.github.io/itmo_conspects/conspects/physics3/physics3_superconspect.pdf>
>
> This edition corrects the derivation and the physical interpretation for the lecture plan **"Atomic structure and hybridization (CH₄)"**. Hybridization itself is not part of the conspect and is added on top of it.

# Part I. Atomic structure (conspect §5)

## Thomson's model

By the end of the nineteenth century experiments had identified the electron. Atomic neutrality required a balancing positive charge. In **Thomson's model** this positive charge filled the atomic volume, with electrons embedded in it. The length scale of an atom is of order $10^{-10}$ m.

## Rutherford's experiment

Geiger and Marsden directed alpha particles at thin metal foils. Most particles passed nearly straight through, while a small fraction scattered through very large angles. A diffuse positive charge gave too little large-angle scattering. Rutherford explained the distribution with a compact, positively charged nucleus.

For elastic scattering in a repulsive Coulomb field from a stationary nucleus, the angle satisfies $\theta=2\arctan(a/|b|)$, where $b$ is the impact parameter and $2a$ is the distance of closest approach in a head-on encounter. At $b=0$ the limiting angle is $180^\circ$. The animation compares the computed Coulomb paths with a qualitative illustration for a diffuse charge.

A classical electron in a circular orbit accelerates and would radiate. The total mechanical energy would fall. For a sequence of nearly circular Coulomb orbits, $E=-kZe^2/(2r)$ and $v^2=kZe^2/(mr)$, so the orbit would shrink and the speed would increase. The spiral in the lecture illustrates instability. It supplies no collapse time.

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

For one electron of mass $m$ and charge $-e$ orbiting a fixed nucleus of charge $Ze$, let $k=1/(4\pi\varepsilon_0)$. Combining circular force balance with Bohr's postulate gives

$$
F = ma = \frac{mv^2}{r} = \frac{kZe^2}{r^2} = \frac{\hbar^2 n^2}{m r^3}
$$

The radius of an orbit is calculated as

$$
r_n = \frac{\hbar^2 n^2}{kZme^2},
$$

where $Z$ is the nuclear charge number.

For hydrogen the radius of the first orbit is

$$
r_1 = \frac{\hbar^2}{ke^2m} \approx 0.529\ \text{Å} = 52.9\ \text{pm}
$$

(the conspect prints "0.529 nm" — that is off by a factor of ten).

Then, knowing the radius of the first orbit, the other orbits can be found from

$$
r_n = n^2 r_1\quad(Z=1).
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
E_1 = -\frac{k^2 Z^2 m e^4}{2\hbar^2} \approx -13.6\,Z^2\ \text{eV}.
$$

Bound states above the ground state are **excited**. Their lifetimes depend on the transitions available. An allowed optical transition can occur on a nanosecond scale, while a metastable state can persist much longer. See [NIST on transition probabilities and lifetimes](https://www.nist.gov/pml/atomic-spectroscopy-compendium-basic-ideas-notation-data-and-formulas/atomic-spectroscopy-atomic).

The continuum starts at $E=0$ with this choice of energy reference. The ionization energy from a bound level $n$ is $-E_n$, about 13.6 eV for the hydrogen ground state.

## Spectral series

Bohr's theory gave quantitative agreement with experiment for the frequencies emitted by hydrogen. The emission frequencies form **series**, in which the electron moves from level $n$ to level $m$ ($n>m$):

$$
\nu = \frac{k^2 Z^2 e^4 m_e}{4\pi\hbar^3}\left(\frac{1}{m^2} - \frac{1}{n^2}\right).
$$

For a nucleus of infinite mass, the vacuum wavelength is given by the Rydberg formula

$$
\frac{1}{\lambda}= R_\infty Z^2\left(\frac{1}{m^2}-\frac{1}{n^2}\right),
\qquad R_\infty=\frac{m_e k^2 e^4}{4\pi c\hbar^3}.
$$

In this equation $m$ labels the lower state and $m_e$ is the electron mass. Replacing $m_e$ by the reduced mass accounts for the leading finite-nuclear-mass effect. Wave2D uses the fixed-nucleus approximation and vacuum wavelengths. For example $3\to2$ gives about 656.1 nm in this approximation. See [NIST fundamental constants](https://physics.nist.gov/cuu/Constants/Table/allascii.txt).

For hydrogen, transitions ending at $m=1$ form the ultraviolet **Lyman series**. The first few **Balmer** lines ($m=2$) are visible. The series converges near 365 nm in the ultraviolet. **Paschen** lines ($m=3$) are in the infrared.

## The Franck–Hertz experiment

In a mercury vapour tube electrons accelerate toward a grid. A small retarding potential between the grid and the collector selects electrons with sufficient remaining energy. Inelastic collisions that excite mercury atoms can remove about 4.9 eV at a time. If the last such collision occurs close to the grid, fewer electrons can reach the collector.

Current maxima and minima recur at intervals of roughly 4.9 V. Contact potentials and the details of the tube affect the absolute positions and shapes. Wave2D illustrates the spacing with a simplified current curve. See the [Franck–Hertz lab at SUNY Cortland](https://facultyweb.cortland.edu/douglas.armstead/S19/intermediate/Lab10FranckHertz.pdf).

## Achievements and limitations of Bohr's theory

The model gives quantitative gross energies for hydrogen and other one-electron ions. Its circular orbits and postulated quantization do not supply a theory of multi-electron spectra, line intensities, spin or fine structure. Schrödinger's equation recovers the nonrelativistic Coulomb energies with different angular momentum states.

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
\hat L_x = i\hbar\left(\sin\varphi\frac{\partial}{\partial\theta} + \cot\theta\cos\varphi\frac{\partial}{\partial\varphi}\right),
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

For hydrogen with fixed proton, the attractive electrostatic potential energy is $U(r)=-e^2/(4\pi\varepsilon_0 r)$. The stationary Schrödinger equation reads

$$
-\frac{\hbar^2}{2m_e}\nabla^2\psi(\mathbf r)-\frac{e^2}{4\pi\varepsilon_0 r}\psi(\mathbf r)=E\psi(\mathbf r).
$$

Spherical symmetry permits separation of variables. Individual states can still depend on both angles.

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

Separation gives two equations. The angular equation is

$$
\frac{1}{\sin\theta}\frac{\partial}{\partial\theta}
\left(\sin\theta\frac{\partial Y}{\partial\theta}\right)
+\frac{1}{\sin^2\theta}\frac{\partial^2 Y}{\partial\varphi^2}
=-l(l+1)Y.
$$

Equivalently, $\hat L^2 Y=\hbar^2 l(l+1)Y$. The radial equation for $u(r)=rR(r)$ is

$$
-\frac{\hbar^2}{2m_e}\frac{d^2u}{dr^2}
+\left[U(r)+\frac{\hbar^2 l(l+1)}{2m_e r^2}\right]u=Eu.
$$

Writing $Y(\theta,\varphi)=\Theta(\theta)\Phi(\varphi)$ and multiplying the angular equation by $\sin^2\theta/Y$ gives

$$
\frac{\sin\theta}{\Theta}\frac{d}{d\theta}
\left(\sin\theta\frac{d\Theta}{d\theta}\right)+
l(l+1)\sin^2\theta=-\frac{\Phi''}{\Phi}=m^2.
$$

Single-valued eigenfunctions of $\hat L_z$ are proportional to $e^{im\varphi}$ with integer $m$. Regularity at the poles gives $l=0,1,\ldots$ and $|m|\le l$. The orbital angular momentum magnitude and the projection on the chosen axis are

$$
L=\hbar\sqrt{l(l+1)},\qquad L_z=\hbar m.
$$

The operators $\hat L^2$ and $\hat L_z$ commute. Different components generally do not, for example $[\hat L_x,\hat L_y]=i\hbar\hat L_z$. One cannot in general assign three simultaneous definite projections. See [JILA on angular momentum](https://jila.colorado.edu/~ajsh/courses/astr5110_20/notes/angmom.pdf).

## Hydrogenic states

For a nucleus of charge $Ze$ and mass $M$, use $U(r)=-kZe^2/r$ and the reduced mass $\mu=m_eM/(m_e+M)$ in the relative-coordinate equation. For regular, normalizable bound states,

$$
E_n=-\frac{k^2Z^2e^4\mu}{2\hbar^2n^2},
\qquad n=1,2,\ldots,\quad l=0,\ldots,n-1.
$$

For a fixed nucleus $\mu\to m_e$. The integers $n$, $l$ and $m$ label a basis of spatial orbitals. Different complex orbitals can have the same density. In particular $Y_l^{+m}$ and $Y_l^{-m}$ have the same squared magnitude. Real $p_x,p_y$ orbitals are combinations of the $m=\pm1$ states. See the [University of Virginia hydrogen atom notes](https://galileo.phys.virginia.edu/classes/751.mf1i.fall02/HydrogenAtom.htm).

Probability in a volume element is $|\psi|^2\,d^3r$. After integrating over solid angle the radial probability is $r^2|R(r)|^2\,dr$. The factor $r^2$ matters when sampling the orbital cloud. For hydrogen $1s$, the point density peaks at the origin while the radial density peaks at the Bohr radius in the fixed-nucleus approximation.

A multi-electron atom has a joint state that includes spin and is antisymmetric under exchange of two electrons. Individual orbitals are useful components of approximate descriptions of that state.

## Orbitals and their labels

At the $n$-th level there are $n$ possible orbital numbers $l$ (from $0$ to $n-1$), and for each number $l$ there are $2l+1$ possible magnetic numbers $m$. From this it follows that at the $n$-th energy level there are $n^2$ orbitals.

Each group of lines was given a letter designation:

- for $l=0$, the **s** orbital — *sharp*;
- for $l=1$, the **p** orbital — *principal*;
- for $l=2$, the **d** orbital — *diffuse*;
- for $l=3$, the **f** orbital — *fundamental*.

These terms described the character of the spectral lines, not the orbitals themselves. The orbitals themselves are denoted by a combination of the principal quantum number and the letter, for example $3s$ — the orbital for $n=3$ and $l=0$.

## Magnetic moment

For a particle of charge $q$ and mass $m_e$, the orbital magnetic moment is $\boldsymbol{\mu}_L=(q/2m_e)\mathbf L$. For an electron $q=-e$. Using $e>0$ defines a positive Bohr magneton

$$
\mu_B=\frac{e\hbar}{2m_e}\approx9.274\times10^{-24}\ \mathrm{J/T},
\qquad \mu_{L,z}=-m\mu_B .
$$

In a field $B$ along $+z$ the orbital contribution to the energy is $-\mu_{L,z}B=+m\mu_B B$. The sign of the magnetic moment is opposite to the sign of the energy shift for $B>0$. See [OpenStax on the electron's orbital magnetic moment](https://openstax.org/books/university-physics-volume-3/pages/8-2-orbital-magnetic-dipole-moment-of-the-electron).

## The Stern–Gerlach experiment

In 1922 Stern and Gerlach observed splitting of a beam of neutral silver atoms in an inhomogeneous magnetic field. In the geometry used in the lecture,

$$
F_z\simeq\mu_z\frac{\partial B_z}{\partial z}.
$$

In the modern description, ground-state silver has a single valence electron in an $s$ orbital. In the approximation that neglects nuclear effects, the two branches correspond to the spin projections of this electron. Its spin quantum number is fixed at $s=1/2$. The two **projection** quantum numbers are $m_s=\pm1/2$.

$$
|\mathbf S|=\hbar\sqrt{s(s+1)},\qquad S_z=m_s\hbar,
\qquad \boldsymbol{\mu}_S=-g_s\mu_B\,\mathbf S/\hbar,\quad g_s\approx2 .
$$

For a positive field gradient the $m_s=+1/2$ branch deflects toward negative $z$. In the simulation, a constant gradient in the magnet gives transverse acceleration, followed by drift at constant velocity. The deflection scale is relative. See the [University of Wisconsin laboratory notes](https://www.physics.wisc.edu/courses/home/spring2018/407/experiments/stern-gerlach/stern_html.html).

## The Pauli exclusion principle

Electrons are fermions. Two electrons cannot occupy the same complete one-electron state. One spatial orbital can therefore accommodate two electrons, with opposite projections on the same spin axis. In the ground-state filling model, Hund's rule favours single occupation of degenerate orbitals in a subshell with parallel spins before pairing.

Each subshell with angular momentum $l$ contains $2l+1$ spatial orbitals and can accommodate $2(2l+1)$ electrons. Summing over the shell gives

$$
2\sum_{l=0}^{n-1}(2l+1)=2n^2.
$$

This counts capacity. In multi-electron atoms the subshells generally have different energies, including within a single shell. Helium has configuration $1s^2$. The lecture presets show just the $2p$ subshell for carbon ($2p^2$) and neon ($2p^6$). Closed valence shells often lead to low chemical reactivity. See [OpenStax on exclusion and the periodic table](https://openstax.org/books/university-physics-volume-3/pages/8-4-the-exclusion-principle-and-the-periodic-table).

## Total angular momentum and magnetism

For one electron the total electronic angular momentum is $\mathbf J=\mathbf L+\mathbf S$. Its possible magnitudes are

$$
|\mathbf J|=\hbar\sqrt{j(j+1)},\qquad j=|l-s|, |l-s|+1,\ldots,l+s.
$$

Unpaired electrons can contribute magnetic moments. Macroscopic ferromagnetism also depends on interactions between electrons and on temperature.

## Level splitting and selection rules

Spin–orbit interaction can split levels at zero applied field. For the simplified **orbital Zeeman effect** the lecture neglects spin-dependent energies. A level with angular momentum $l$ then has $2l+1$ orbital sublevels with shifts $m\mu_B B$. An $s$ level has only $m=0$ and has no orbital splitting.

For a one-electron electric dipole (E1) transition in this basis the angular selection rules are

$$
\Delta l=\pm1,\qquad \Delta m=0,\pm1,\qquad \Delta m_s=0.
$$

The nine allowed sublevel pairs for $3d\to2p$ give only three distinct photon energies in this model, because the shift of the energy difference depends on $m_i-m_f$. Equal energies need not give equal intensities. An E1-forbidden transition can still proceed by other mechanisms. For example $2s\to1s$ in isolated hydrogen can emit two photons. See [JILA on selection rules](https://jila.colorado.edu/~ajsh/courses/astr5110_20/notes/selec.pdf).

## From atomic orbitals to methane

A useful local bond model for methane uses four combinations $(s\pm p_x\pm p_y\pm p_z)/2$ with an even number of minus signs. If the four atomic orbitals are orthonormal, the four combinations are also orthonormal. Their large lobes point along directions proportional to $(1,1,1)$, $(1,-1,-1)$, $(-1,1,-1)$ and $(-1,-1,1)$. Any two corresponding unit vectors have dot product $-1/3$. The ideal tetrahedral angle is therefore $\arccos(-1/3)\approx109.47^\circ$. The animation visualizes a change of basis and a model of the equilibrium geometry. Its time parameter has no chemical or dynamical meaning.
