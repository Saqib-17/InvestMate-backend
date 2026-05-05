import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
    {
        userID: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },

        projectID: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Project',
            required: true,
            index: true,
        },

        projectName: {
            type: String,
            required: true,
        },

        userDetails: {
            fullName: { type: String, required: true },
            email: { type: String, required: true },
            phone: { type: String, required: true },
        },

        rewardTier: {
            type: String,
            enum: ['Revenue', 'Profit Share'],
            required: true,
            index: true,
        },

        investedAmount: {
            type: Number,
            required: true,
            min: 0,
            validate: {
                validator: function (value) {
                    // Skip tier validation for Return payments (which are pools)
                    if (this.paymentType === 'Return') return value > 0;

                    if (this.rewardTier === 'Revenue') {
                        return [5000, 10000, 20000, 50000, 100000].includes(value);
                    }
                    if (this.rewardTier === 'Profit Share') {
                        return [100000, 200000, 300000, 400000, 500000].includes(value);
                    }
                    return false;
                },
                message: 'Invalid investment amount for the selected tier',
            },
            index: true,
        },

        paymentMethod: {
            type: String,
            enum: ['MobileBanking', 'Credit/Debit', 'Bank'],
            required: true,
        },

        mobileBankingType: {
            type: String,
            enum: ['bkash', 'nagad', 'rocket', 'upay', 'none'],
            default: 'none',
            validate: {
                validator: function (value) {
                    if (this.paymentMethod === 'MobileBanking') {
                        return value !== 'none';
                    }
                    return true;
                },
                message: 'mobileBankingType is required when paymentMethod is MobileBanking',
            },
        },

        transactionID: {
            type: String,
            required: true,
            unique: true,
            index: true,
        },

        totalReturned: {
            type: Number,
            default: 0,
            min: 0,
        },

        remainingReturnableAmount: {
            type: Number,
            required: true,
            min: 0,
        },

        status: {
            type: String,
            enum: ['pending', 'confirmed', 'completed', 'cancelled', 'failed'],
            default: 'pending',
            index: true,
        },

        paymentType: {
            type: String,
            enum: ['Investment', 'Return'],
            default: 'Investment',
            index: true,
        },

        sslSessionId: {
            type: String,
            index: true,
        },

        metadata: {
            type: mongoose.Schema.Types.Mixed,
        },

        isLocked: {
            type: Boolean,
            default: false,
        },

        isDeleted: {
            type: Boolean,
            default: false,
            index: true,
        },
    },
    { timestamps: true }
);

paymentSchema.index({
    projectID: 1,
    rewardTier: 1,
    investedAmount: 1,
    status: 1,
});

paymentSchema.methods.applyReturn = function (amount) {
    if (amount <= 0) throw new Error('Invalid return amount');
    if (amount > this.remainingReturnableAmount)
        throw new Error('Return exceeds remaining amount');

    this.totalReturned += amount;
    this.remainingReturnableAmount -= amount;

    if (this.remainingReturnableAmount === 0) {
        this.status = 'completed';
    }
};

export default mongoose.model('Payment', paymentSchema);
