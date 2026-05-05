import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
    {
        fullName: {
            type: String,
            required: true,
            trim: true,
        },

        email: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
            match: [/^\S+@\S+\.\S+$/, 'Invalid email format'],
            index: true,
        },

        phone: {
            type: String,
            required: true,
            unique: true,
            index: true,
        },

        password: {
            type: String,
            required: true,
            minlength: 6,
            select: false,
        },

        address: {
            street: String,
            city: String,
            country: String,
            postalCode: String,
        },

        documents: {
            NID: String,
            bankStatement: String,
            proofOfAddress: String,
        },

        profileImage: String,

        featured: {
            type: Boolean,
            default: false,
            index: true,
        },

        featuredInfo: {
            position: String,
            brief: String,
        },

        totalInvestment: {
            type: Number,
            default: 0,
            min: 0,
        },

        walletBalance: {
            type: Number,
            default: 0,
            min: 0,
        },

        totalReturned: {
            type: Number,
            default: 0,
            min: 0,
        },

        role: {
            type: String,
            enum: ['user', 'admin'],
            default: 'user',
            index: true,
        },

        isDeleted: {
            type: Boolean,
            default: false,
            index: true,
        },

        projects: [
            {
                projectID: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'Project',
                    required: true,
                },
                amount: {
                    type: Number,
                    required: true,
                    min: 0,
                },
                status: {
                    type: Boolean,
                    default: true,
                },
                pendingReturns: {
                    type: Number,
                    default: 0,
                    min: 0,
                },
                paymentMethod: {
                    type: String,
                    enum: ['MobileBanking', 'Credit/Debit', 'Bank'],
                    default: 'Credit/Debit',
                },
                mobileBankingType: {
                    type: String,
                    enum: ['bkash', 'nagad', 'rocket', 'upay', 'none'],
                    default: 'none',
                },
                isClosed: {
                    type: Boolean,
                    default: false,
                },
                closedAt: {
                    type: Date,
                }
            },
        ],
    },
    { timestamps: true }
);

// Encrypt password before saving
userSchema.pre('save', async function () {
    if (!this.isModified('password')) return;
    this.password = await bcrypt.hash(this.password, 10);
});

// Method to compare password
userSchema.methods.comparePassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

export default mongoose.model('User', userSchema);
