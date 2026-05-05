import mongoose from 'mongoose';

const returnDistributionSchema = new mongoose.Schema(
    {
        userID: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },

        paymentID: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Payment',
            required: true,
            index: true,
        },

        investedAmount: {
            type: Number,
            required: true,
            min: 0,
        },

        returnAmount: {
            type: Number,
            required: true,
            min: 0,
        },

        previousReturned: {
            type: Number,
            required: true,
            min: 0,
        },

        totalReturnedAfterThis: {
            type: Number,
            required: true,
            min: 0,
        },

        status: {
            type: String,
            enum: ['processed', 'failed'],
            default: 'processed',
            index: true,
        },
    },
    { _id: false }
);

const returnBatchSchema = new mongoose.Schema(
    {
        projectID: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Project',
            required: true,
            index: true,
        },

        rewardTier: {
            type: String,
            enum: ['Revenue', 'Profit Share'],
            required: true,
            index: true,
        },

        categoryAmount: {
            type: Number,
            required: true,
            min: 0,
        },

        distributionMode: {
            type: String,
            enum: ['proportional', 'flat'],
            default: 'proportional',
            index: true,
        },

        amountPerUser: {
            type: Number,
            required: true,
            min: 0,
        },

        totalUsers: {
            type: Number,
            required: true,
            min: 0,
        },

        totalDistributedAmount: {
            type: Number,
            required: true,
            min: 0,
        },

        distributions: [returnDistributionSchema],

        approvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            index: true,
        },

        approvalNote: String,

        status: {
            type: String,
            enum: ['processing', 'completed', 'reverted'],
            default: 'completed',
            index: true,
        },
    },
    { timestamps: true }
);

returnBatchSchema.index({
    projectID: 1,
    rewardTier: 1,
    createdAt: -1,
});

export default mongoose.model('ReturnBatch', returnBatchSchema);
