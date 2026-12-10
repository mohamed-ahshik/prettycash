import { brand } from '../brand';

it('matches the official brand kit', () => {
  expect(brand).toMatchObject({
    white: '#FFFFFF',
    green: '#00674F',
    mint: '#34D399',
    amber: '#EEA60E',
    yellow: '#FECB37',
    paleYellow: '#FEE160',
  });
});
