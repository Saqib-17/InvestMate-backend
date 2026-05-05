/**
 * Analytics Helper for InvestMate
 * Handles dynamic calculations for ROI, Projected Returns, and Durations.
 */

export const calculateROI = (totalReturned, totalInvested) => {
    if (!totalInvested || totalInvested === 0) return 0;
    const roi = ((totalReturned - totalInvested) / totalInvested) * 100;
    return Math.round(roi * 100) / 100;
};

export const calculateProjectedReturn = (investedAmount, annualReturnPercent, durationMonths) => {
    if (!investedAmount || !annualReturnPercent || !durationMonths) return 0;
    // Simple projection: (invested * (annualReturn/100) * (months/12)) + invested
    // Note: This logic assumes simple interest for projection as per original code.
    const interest = investedAmount * (annualReturnPercent / 100) * (durationMonths / 12);
    // Return ONLY the interest? Or Total? 
    // Original code: return Math.round((investedAmount + interest) * 100) / 100; (Total)
    // Wait, let's check usage. In userController it sums it up to 'projectedTotalReturns'.
    // If it returns Total, then summing it up means "Total Portfolio Value at Maturity".
    return Math.round((investedAmount + interest) * 100) / 100;
};

export const calculateRunningDuration = (startDate) => {
    if (!startDate) return 0;
    const now = new Date();
    const start = new Date(startDate);
    const diffTime = Math.abs(now - start);
    const diffMonths = diffTime / (1000 * 60 * 60 * 24 * 30.44); // Average month length
    return Math.round(diffMonths * 10) / 10;
};

export default {
    calculateROI,
    calculateProjectedReturn,
    calculateRunningDuration
};
