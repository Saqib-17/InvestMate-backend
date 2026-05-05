import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
            index: true,
        },

        titleImage: String,
        titleVideoLink: String,

        helperImages: {
            type: [String],
            validate: [(val) => val.length <= 3, 'Max 3 helper images'],
        },

        description: String,
        businessType: String,
        industry: String,

        projectType: {
            type: String,
            enum: ['fintech', 'renewableenergy', 'realestate'],
            required: true,
            index: true,
        },

        rewardTier: {
            type: String,
            enum: ['Revenue', 'Profit Share'],
            required: true,
            index: true,
        },

        establishedIn: Date,

        investmentDurationMonths: {
            type: Number,
            required: true,
            min: 1,
        },

        annualReturn: {
            type: Number,
            required: true,
            min: 0,
        },

        goal: {
            type: Number,
            required: true,
            min: 0,
        },

        raised: {
            type: Number,
            default: 0,
            min: 0,
        },

        riskGrade: {
            type: String,
            enum: ['A', 'B', 'C', 'D', 'E'],
            index: true,
        },

        invested: [
            {
                userID: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'User',
                    required: true,
                },
                investedAmount: {
                    type: Number,
                    required: true,
                    min: 0,
                },
                date: {
                    type: Date,
                    default: Date.now,
                },
            },
        ],

        totalInvestors: {
            type: Number,
            default: 0,
            min: 0,
        },

        totalReturnDistributed: {
            type: Number,
            default: 0,
            min: 0,
        },

        revenueTierStats: {
            5000: { type: Number, default: 0 },
            10000: { type: Number, default: 0 },
            20000: { type: Number, default: 0 },
            50000: { type: Number, default: 0 },
            100000: { type: Number, default: 0 },
        },

        profitShareTierStats: {
            100000: { type: Number, default: 0 },
            200000: { type: Number, default: 0 },
            300000: { type: Number, default: 0 },
            400000: { type: Number, default: 0 },
            500000: { type: Number, default: 0 },
        },

        status: {
            type: String,
            enum: ['draft', 'active', 'funded', 'closed'],
            default: 'draft',
            index: true,
        },

        isDeleted: {
            type: Boolean,
            default: false,
            index: true,
        },

        comments: [
            {
                userID: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'User',
                    required: true,
                },
                name: String,
                comment: String,
                createdAt: {
                    type: Date,
                    default: Date.now,
                },
            },
        ],

        ratings: [
            {
                userID: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'User',
                    required: true,
                },
                rating: {
                    type: Number,
                    required: true,
                    min: 1,
                    max: 5,
                },
            },
        ],

        averageRating: {
            type: Number,
            default: 0,
        },
        projectedROI: {
            type: Number,
            default: 0, // In percentage
        },
        expectedCompletionDate: {
            type: Date,
        },
        closedAt: {
            type: Date,
        },
    },
    { timestamps: true }
);

projectSchema.index({ status: 1, riskGrade: 1 });

export default mongoose.model('Project', projectSchema, 'projects');
