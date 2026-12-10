// Hive Astra v4 · body fact cards. Values are from NASA's Planetary Fact Sheets (NASA GSFC NSSDCA,
// https://nssdc.gsfc.nasa.gov/planetary/factsheet/, read Dec 10, 2026): mass, mean/surface gravity, equatorial diameter
// (2 x equatorial radius), length of day (solar day; Sun and Mercury use the listed rotation/solar-day hours), sidereal orbit
// period, number of natural satellites, and mean temperature (surface; Jupiter to Neptune at the 1 bar level). The Sun's orbit
// around the galaxy is the commonly cited ~230 million years. Kid-friendly blurbs are written for Hive Astra.
export const FACTS_SOURCE = { name: 'NASA Planetary Fact Sheets (NASA GSFC / NSSDCA)', url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/', asOf: 'Dec 10, 2026' };
export const FACTS = {
  sun: { type: 'G2V star · our Sun', diameter: '1,392,684 km', mass: '1,988,400 × 10²⁴ kg', massX: '332,900× Earth', gravity: '274.0 m/s²', gravityX: '28× Earth', day: '609 hours at the equator (about 25 Earth days)', year: 'About 230 million years to orbit the Milky Way', moons: '0 (8 planets orbit it)', temp: '5,505 °C at the surface (5,772 K)',
    blurb: 'The Sun is a giant ball of glowing gas. It is so big that about 1.3 million Earths could fit inside it, and its light and heat make life on Earth possible.' },
  mercury: { type: 'Terrestrial planet', diameter: '4,881 km', mass: '0.330 × 10²⁴ kg', massX: '0.055× Earth', gravity: '3.70 m/s²', gravityX: '0.38× Earth', day: '4,222.6 hours (176 Earth days) from sunrise to sunrise', year: '88.0 Earth days', moons: '0', temp: '167 °C average',
    blurb: 'Mercury is the smallest planet and the closest to the Sun. It zooms around the Sun in just 88 days, but one day-and-night there lasts about 176 Earth days!' },
  venus: { type: 'Terrestrial planet', diameter: '12,104 km', mass: '4.87 × 10²⁴ kg', massX: '0.82× Earth', gravity: '8.87 m/s²', gravityX: '0.90× Earth', day: '2,802 hours (117 Earth days) from sunrise to sunrise', year: '224.7 Earth days', moons: '0', temp: '464 °C average',
    blurb: 'Venus is wrapped in thick, bright clouds that trap heat, which makes it the hottest planet, even hotter than Mercury. It also spins backwards compared with most planets.' },
  earth: { type: 'Terrestrial planet · our home', diameter: '12,756 km', mass: '5.97 × 10²⁴ kg', massX: '1× Earth', gravity: '9.82 m/s²', gravityX: '1× Earth', day: '24 hours', year: '365.26 Earth days', moons: '1', temp: '15 °C average',
    blurb: 'Earth is the only place we know with liquid water on the surface and life. The blue you see is the ocean, and the white swirls are clouds.' },
  moon: { type: 'Natural satellite of Earth', diameter: '3,476 km', mass: '0.0735 × 10²⁴ kg', massX: '0.012× Earth', gravity: '1.62 m/s²', gravityX: '0.17× Earth', day: '708.7 hours (29.5 Earth days) from sunrise to sunrise', year: '27.3 Earth days to orbit Earth', moons: '0', temp: '−178 °C to +117 °C at the equator (night to day)',
    blurb: 'The Moon is Earth’s only natural satellite. It always shows us the same face, and because gravity is weaker there, you could jump about six times higher than on Earth.' },
  mars: { type: 'Terrestrial planet', diameter: '6,792 km', mass: '0.642 × 10²⁴ kg', massX: '0.11× Earth', gravity: '3.73 m/s²', gravityX: '0.38× Earth', day: '24.7 hours', year: '687.0 Earth days', moons: '2', temp: '−59 °C average',
    blurb: 'Mars is a cold, dusty desert with the tallest volcano in the solar system. Robot rovers are exploring it right now, looking for signs of ancient water.' },
  jupiter: { type: 'Gas giant', diameter: '142,984 km', mass: '1,898 × 10²⁴ kg', massX: '318× Earth', gravity: '25.9 m/s²', gravityX: '2.6× Earth', day: '9.9 hours', year: '4,332.6 Earth days (11.9 years)', moons: '95', temp: '−108 °C average at the 1 bar level (no solid surface)',
    blurb: 'Jupiter is the biggest planet, with room for more than 1,000 Earths inside. Its Great Red Spot is a storm that has been raging for hundreds of years.' },
  saturn: { type: 'Gas giant', diameter: '120,536 km', mass: '568 × 10²⁴ kg', massX: '95× Earth', gravity: '11.2 m/s²', gravityX: '1.1× Earth', day: '10.7 hours', year: '10,755.7 Earth days (29.4 years)', moons: '274', temp: '−139 °C average at the 1 bar level (no solid surface)',
    blurb: 'Saturn has the most beautiful rings of all, made of billions of pieces of ice and rock. It is so light for its size that it would float in a giant bathtub!' },
  uranus: { type: 'Ice giant', diameter: '51,118 km', mass: '86.8 × 10²⁴ kg', massX: '14.5× Earth', gravity: '9.01 m/s²', gravityX: '0.92× Earth', day: '17.2 hours (spins backwards)', year: '30,685 Earth days (84.0 years)', moons: '28', temp: '−197 °C average at the 1 bar level',
    blurb: 'Uranus is tipped over so far that it rolls around the Sun on its side. Its blue-green color comes from methane gas in its atmosphere.' },
  neptune: { type: 'Ice giant', diameter: '49,528 km', mass: '102 × 10²⁴ kg', massX: '17.1× Earth', gravity: '11.3 m/s²', gravityX: '1.1× Earth', day: '16.1 hours', year: '60,189 Earth days (164.8 years)', moons: '16', temp: '−201 °C average at the 1 bar level',
    blurb: 'Neptune is a deep-blue world with the fastest winds in the solar system. It is so far away that it has only gone around the Sun once since it was discovered in 1846.' },
};
