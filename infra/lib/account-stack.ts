import { CfnParameter, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudtrail from 'aws-cdk-lib/aws-cloudtrail';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

const MONTHLY_BUDGETS_USD = [5, 20];

/** Account-wide guardrails: spend alerts and an audit trail. */
export class AccountStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // A parameter rather than a constant: the repository is public.
    const alertEmail = new CfnParameter(this, 'AlertEmail', {
      type: 'String',
      noEcho: true,
      allowedPattern: '[^@\\s]+@[^@\\s]+\\.[^@\\s]+',
      description: 'Where budget alerts are sent',
    });

    for (const amount of MONTHLY_BUDGETS_USD) {
      new budgets.CfnBudget(this, `Budget${amount}`, {
        budget: {
          budgetName: `cts-monthly-${amount}-usd`,
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount, unit: 'USD' },
          // Alert on real usage, even while free credits are paying for it.
          costTypes: { includeCredit: false, includeRefund: false },
        },
        notificationsWithSubscribers: ['ACTUAL', 'FORECASTED'].map((notificationType) => ({
          notification: {
            notificationType,
            comparisonOperator: 'GREATER_THAN',
            threshold: 100,
            thresholdType: 'PERCENTAGE',
          },
          subscribers: [{ subscriptionType: 'EMAIL', address: alertEmail.valueAsString }],
        })),
      });
    }

    const auditBucket = new s3.Bucket(this, 'AuditLogs', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      minimumTLSVersion: 1.2,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [
        { expiration: Duration.days(365), noncurrentVersionExpiration: Duration.days(30) },
      ],
    });

    new cloudtrail.Trail(this, 'AuditTrail', {
      bucket: auditBucket,
      isMultiRegionTrail: true,
      includeGlobalServiceEvents: true,
      enableFileValidation: true,
    });
  }
}
