// India dates, the same as the server stamps and filters on (the UTC date is a day behind until 05:30).
export const daysAgo = (n) => new Date(Date.now() + 330 * 60000 - n * 864e5).toISOString().slice(0, 10);
export const today = () => daysAgo(0);
