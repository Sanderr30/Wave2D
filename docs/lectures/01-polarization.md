# Lecture 1. Polarization

> English study notes adapted from A. A. Zinchik's lectures in the [ITMO course notes](https://pelmesh619.github.io/itmo_conspects/conspects/physics3/physics3_superconspect.pdf), pp. 2–3. This edition includes corrections and the assumptions used in Wave2D.

## A finite pulse

A monochromatic plane wave is a useful idealization. A pulse has an envelope and a range of frequencies. The lecture animation shows a Gaussian pulse in vacuum. Its intensity has full width at half maximum $\Delta t$ at a fixed point. At a fixed time the corresponding spatial width is

$$
\ell=c\,\Delta t.
$$

A duration of 1 ns gives about 0.300 m. Both the envelope and the carrier propagate at $c$ in vacuum. In a dispersive medium the two velocities can differ, and the shape can change.

A short pulse can be described by a classical field. Its duration alone does not determine the number of photons. A photon in a mode of frequency $\nu$ carries energy $h\nu$.

## The electric field at one position

For a plane wave traveling along $+z$ in vacuum, let $\phi=\omega t-kz$. Write its transverse field as

$$
E_x=A\cos\phi,\qquad E_y=B\cos(\phi+\delta).
$$

At a fixed $z$ the tip of the vector usually traces an ellipse. For $\delta=0$ or $\pi$, or if either amplitude vanishes, a nonzero field oscillates along a line. For $A=B>0$ and $\delta=\pm\pi/2$ it traces a circle. Reversing the relative phase reverses the sense of rotation. The end view of the animation plots this vector at the end of the displayed interval.

For a linearly polarized wave with its electric field at angle $\theta$ to the $x$ axis,

$$
\mathbf E(z,t) =
E_0 \begin{pmatrix}\cos\theta\\\sin\theta\end{pmatrix}
\cos(\omega t-kz).
$$

The polarized component of a light beam has a definite polarization state. An unpolarized beam has no preferred transverse polarization when averaged over the measurement time.

## Projection and intensity

An ideal linear analyzer transmits the projection of the field onto its transmission axis. For linearly polarized input at angle $\varphi$ to that axis, the field amplitude along the axis is $E_0\cos\varphi$. Averaging the squared field gives **Malus's law**

$$
I=I_0\cos^2\varphi.
$$

An ideal polarizer transmits half the intensity of unpolarized light. For unpolarized input followed by three ideal polarizers at $0^\circ$, $45^\circ$ and $90^\circ$, the successive intensities are $I_0/2$, $I_0/4$ and $I_0/8$. Removing the middle polarizer leaves a crossed pair with zero transmission. See [OpenStax on polarization](https://openstax.org/books/university-physics-volume-3/pages/1-7-polarization).

## What a rotating analyzer measures

The simulation mixes a fraction $P_L$ of linearly polarized light with a fraction $1-P_L$ of unpolarized light. The components are mutually incoherent. The analyzer angle is measured from the direction of the polarized component.

$$
\frac{I(\varphi)}{I_0}=\frac{1-P_L}{2}+P_L\cos^2\varphi,\qquad
P_L=\frac{I_{\max}-I_{\min}}{I_{\max}+I_{\min}}.
$$

For nonzero incident intensity this contrast measures the **degree of linear polarization**. When the intensity varies, adjacent extrema occur $90^\circ$ apart. At $P_L=0$ the analyzer reading is constant.

Fully circularly polarized light also gives a constant analyzer reading. An ideal quarter-wave plate adds a relative phase of $\pi/2$ along its principal axes. It converts circular polarization into linear polarization, which an analyzer can extinguish. Unpolarized light remains unpolarized.

## Three polarizer designs

**Dichroism.** In a typical stretched polymer polarizer, the material preferentially absorbs the electric-field component along the aligned absorbing chains. The transmission axis is perpendicular to this direction. A real device has losses and finite extinction.

**Birefringence.** A Nicol prism separates the ordinary and extraordinary rays in calcite. Near the sodium D line, the principal refractive indices are approximately $n_o=1.658$ and $n_e=1.486$. The effective extraordinary index also depends on the angle between the wave normal and the optic axis. The ordinary and extraordinary polarizations are defined relative to the crystal and the propagation direction.

The cement layer has index about 1.55. For the ordinary ray the critical angle at this interface is $\arcsin(1.55/1.658)\approx69.2^\circ$ from the normal. The cut is chosen so that this ray undergoes total internal reflection and reaches an absorbing side face. The extraordinary ray crosses the layer. The diagram omits small surface reflections and refraction at the end faces. See [Fundamentals of Optics on the Nicol prism](https://uomustansiriyah.edu.iq/media/lectures/6/6_2025_04_09%2107_51_57_PM.pdf#page=14).

**Reflection.** For two transparent, nonmagnetic dielectrics of different indices, the Brewster angle of incidence from medium 1 satisfies

$$
\tan\theta_B=\frac{n_2}{n_1}.
$$

At that angle there is no reflected $p$ component. For unpolarized incident light the reflected beam is linearly polarized perpendicular to the plane of incidence. The reflected and refracted rays meet at a right angle. For $n_1=1$ and $n_2=1.5$ the angle is about $56.31^\circ$. The Fresnel equations give $R_p=0$ and $R_s\approx0.148$, so about $7.4\%$ of the total unpolarized incident intensity is reflected at this interface. The familiar $4\%$ applies at normal incidence for this pair of indices. See [Duke University on Brewster's angle](https://webhome.phy.duke.edu/~rgb/Class/phy319/phy319/node45.html).
