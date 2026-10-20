# Trade Sentinel

Create a premium, modern, and clean Trading Journal web application with a dark minimalist theme (dark gray/black background with subtle neon green and clean white accents). The UI should look highly professional, sharp, and high-effort.

I will enter my trades manually. The app must automatically calculate and display the following metrics dynamically in a top dashboard row:

- Win Rate (WR %)

- Max Loss (Biggest single losing trade)

- Max Win (Biggest single winning trade)

- Average Risk-to-Reward (Average R:R calculated from closed trades)

- Total Net Profit/Loss ($ or % based on user input)

- Total Executed Trades (Count of Wins vs Losses)

Main Features needed:

1. "Add New Trade" Form:

Inputs for: Date/Time, Asset/Ticker (e.g., EURUSD, BTC), Direction (Long/Short), Status (Win / Loss / Break-Even), Risked Amount ($), Return Amount ($ or R-multiple), Setup/Strategy Notes (e.g., Order Block, Liquidity Sweep, Tape Reading), and a Psychology/Emotion Tag selector (e.g., Patient, FOMO, Anxious, Disciplined).

2. Analytics Dashboard:

Clean visual cards for the calculated metrics mentioned above (WR, Max Loss, Max Win, Avg RR, Net Profit).

3. Trade Logs Table:

A sleek table below the dashboard displaying all past manually entered trades. Each row should show the trade details with a clean badge for Win (green) or Loss (red). Include an option to delete a trade.

Make the UI fully interactive and state-driven so that as soon as I manually add or delete a trade, all the metrics (Win Rate, Max Win/Loss, Average RR) update instantly on the screen without needing a page refresh.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://tradesentinel.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/aa63eac5-16a7-47f3-8757-20e1b9be1377).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
