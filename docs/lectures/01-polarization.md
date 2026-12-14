# Lecture 1. Polarization

> English translation of the first lecture from the ITMO conspect *"Physical foundations of computer and network technologies"* (lectures by A. A. Zinchik).
> Source: <https://pelmesh619.github.io/itmo_conspects/conspects/physics3/physics3_superconspect.pdf>, pp. 2–3.

## From waves to quanta

Last semester we talked about plane infinite waves. In reality waves are not infinite — they are described as a pulse, a single short-lived disturbance.

Light is emitted by atoms over a finite time, on the order of nanoseconds. The result is a finite light pulse whose propagation length can be calculated as

$$
l = c \cdot t,
$$

which means that a localized light pulse can be treated as a particle. This is where the concept of a quantum appears: an atom cannot emit less than one photon, so a photon is a quantum — an indivisible portion.

From last semester we know that an electron can overcome a potential barrier by behaving as a wave, owing to its size. A consequence of this is a limit on the size of a transistor.

Such an effect does not agree with the notions of classical physics. Classical physics (including Newtonian mechanics) deals with larger orders of magnitude and with speeds much lower than the speed of light. In Hamiltonian mechanics, which is based on the concept of the Hamiltonian (the total energy operator), the notion of a trajectory disappears.

## Description of a polarized wave

We will write the wave in the form

$$
E(z,t) = \mathrm{Re}\left(E_0\, e^{i(\omega t - kz)}\right).
$$

If the wave does not lie along the axes of the coordinate system, a rotation matrix is added:

$$
E(z,t) = \mathrm{Re}\left(E_0
\begin{pmatrix}
\cos\theta\\
\sin\theta
\end{pmatrix}
e^{i(\omega t - kz)}\right).
$$

Light is considered **polarized** if the directions of oscillation of the light vector $\vec{E}$ are ordered in some way.

In the simplest case the polarization is **linear** (or plane) — the field-strength vector oscillates in a single plane.

Most household light sources emit **unpolarized** waves: in them, oscillations in different directions rapidly and randomly replace one another. With a device called a **polarizer** one can obtain polarized light by absorbing photons whose field-strength vector has a different orientation. A polarizer that only partially blocks oscillations perpendicular to its plane is called **imperfect**. The quality of a polarizer depends on its thickness and material.

With another device — a **monochromator** — one can obtain a monochromatic wave. Since light of different wavelengths has different refractive indices, a monochromator is able to transmit light of the required wavelength.

If light is poorly polarized, it is called **partially polarized**.

If partially polarized light is passed through a polarizer and the device is rotated, the intensity of the transmitted light around the direction of the beam will vary from $I_{\min}$ to $I_{\max}$. Moreover, because the polarizer is symmetric, the angle between the positions of $I_{\min}$ and $I_{\max}$ is $\pi/2$.

The **degree of polarization**

$$
P = \frac{I_{\max} - I_{\min}}{I_{\max} + I_{\min}}
$$

expresses how strongly the light is polarized.

However, since the polarizer does not transmit rays in the "wrong" direction, the light intensity decreases. **Malus's law** states that the fraction of the outgoing intensity relative to the incoming intensity equals $\cos^2\varphi$, where $\varphi$ is the angle between the plane of the polarizer and the plane of oscillation of $\vec{E}$:

$$
I = I_0 \cos^2\varphi.
$$

If natural (unpolarized) light is passed through a polarizer, the intensity of the outgoing light is

$$
I = \frac{1}{2} I_0.
$$

This is because in natural light the waves are directed in all directions with equal probability, and the average value of $\cos^2\varphi$ is $\tfrac{1}{2}$.

There is also **circular (or elliptical) polarization**, when the vector $\vec{E}$ rotates in the plane perpendicular to the direction of wave propagation, forming a helix in space.

## Three ways to produce polarized light

In total there are three ways to polarize light:

1. **Absorption (or dichroism).** Light passes through a substance with long filamentary molecules. Along the molecules light passes freely, while across the molecules it does not pass.
   Most such linear polarizers (the so-called *polaroids*) consist of a polymer film or a nitrocellulose film with particles of tourmaline or herapathite crystals.

2. **Refraction.** A **Nicol prism** uses double refraction of light. It employs an anisotropic crystal of Iceland spar (calcite), in which:
   - rays polarized horizontally have refractive index $n_o = 1.66$ — they are called **ordinary** rays;
   - rays polarized vertically have refractive index $n_e = 1.51$ — they are called **extraordinary** rays.

   A Nicol prism consists of two identical triangular-section prisms. The ordinary ray undergoes total internal reflection at the cementing layer with $n = 1.55$ and is absorbed, while the extraordinary ray passes freely through it and through the second prism, since the refractive indices are approximately equal.

3. **Reflection.** Stoletov proposed making a polarizer out of glass. At a certain angle of incidence,

   $$
   \alpha = \arctan n
   $$

   (known as **Brewster's angle**), the reflected light becomes polarized. For glass this angle is approximately $59^\circ$; however, the reflected light has an intensity of only 4% of the incoming intensity.

   Stoletov proposed using several glass plates to increase the intensity — this device, consisting of a stack of glass plates, became known as the **Stoletov stack**.

   Brewster's angle is used in the manufacture of lasers to obtain polarized waves.

---

*Translator's notes:*

- *The source gives $n_o$ for both rays of calcite; the extraordinary index is written here as $n_e$, since the same source lists two different values (1.66 and 1.51) and calls them ordinary and extraordinary respectively.*
- *The original text has no section headings; they were added for readability. The wording otherwise follows the source.*
