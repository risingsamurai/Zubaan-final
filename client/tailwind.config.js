/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}', './ui/**/*.{js,ts,jsx,tsx}', './modules/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        graphite: '#1a1a2e',
        surface: '#16213e',
        borderLayer: '#0f3460',
        offWhite: '#e8e8e8',
        saffron: '#e94560',
        customGreen: '#2ecc71',
        customRed: '#e74c3c',
      },
      fontFamily: {
        sans: ['var(--z-font)'],
        mono: ['var(--z-mono)'],
      },
      spacing: {
        grid: '8px',
      },
      // Type scale 12 / 14 / 16 / 20 / 24 / 32 / 40: nothing in the app is larger than 40px
      fontSize: {
        xs: ['12px', '16px'], sm: ['14px', '20px'], base: ['16px', '24px'], lg: ['18px', '26px'], xl: ['20px', '28px'],
        '2xl': ['24px', '32px'], '3xl': ['32px', '40px'], '4xl': ['40px', '48px'], '5xl': ['40px', '48px'], '6xl': ['40px', '48px'],
        '7xl': ['40px', '48px'], '8xl': ['40px', '48px'], '9xl': ['40px', '48px'],
      },
    },
  },
  plugins: [],
};
