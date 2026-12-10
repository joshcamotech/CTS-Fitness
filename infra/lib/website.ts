import * as path from 'node:path';
import { CfnOutput, Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';

export const WEBSITE_DOMAIN = 'ctsfitness.camotechsolutions.com.au';

// Compiled to infra/dist/lib, so the repository root is three levels up.
const SITE_DIR = path.join(__dirname, '..', '..', '..', 'docs');

// CloudFront only accepts certificates from us-east-1.
const CERTIFICATE_ARN = /^arn:aws:acm:us-east-1:\d{12}:certificate\/[0-9a-f-]+$/;

export interface WebsiteProps {
  /**
   * ACM certificate for WEBSITE_DOMAIN, created by hand. Without it the site is
   * served only on its cloudfront.net address.
   */
  certificateArn?: string;
}

/** The legal and support pages in /docs: private bucket behind CloudFront. */
export class Website extends Construct {
  constructor(scope: Construct, id: string, props: WebsiteProps = {}) {
    super(scope, id);

    const { certificateArn } = props;
    if (certificateArn && !CERTIFICATE_ARN.test(certificateArn)) {
      // The value is left out of the message: it contains the account ID.
      throw new Error('The website certificate must be an ACM certificate ARN in us-east-1');
    }

    const bucket = new s3.Bucket(this, 'Content', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
    });

    // The pages are plain HTML and one stylesheet, so nearly everything can be
    // refused. Adding a script, font or image elsewhere means widening this.
    const headers = new cloudfront.ResponseHeadersPolicy(this, 'SecurityHeaders', {
      securityHeadersBehavior: {
        contentSecurityPolicy: {
          contentSecurityPolicy:
            "default-src 'none'; style-src 'self'; img-src 'self'; " +
            "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          override: true,
        },
        // No includeSubdomains: this site must not set policy for its siblings.
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(365),
          includeSubdomains: false,
          override: true,
        },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
      },
    });

    const distribution = new cloudfront.Distribution(this, 'Cdn', {
      comment: 'CTS Fitness website',
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: headers,
      },
      // S3 answers 403 for a missing file; show the support page as a 404.
      errorResponses: [
        { httpStatus: 403, responseHttpStatus: 404, responsePagePath: '/index.html' },
      ],
      // The cheaper price classes leave out Australian edge locations.
      priceClass: cloudfront.PriceClass.PRICE_CLASS_ALL,
      ...(certificateArn && {
        domainNames: [WEBSITE_DOMAIN],
        certificate: acm.Certificate.fromCertificateArn(this, 'Certificate', certificateArn),
        minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      }),
    });

    new s3deploy.BucketDeployment(this, 'Publish', {
      // CNAME and .nojekyll only mean something to GitHub Pages.
      sources: [s3deploy.Source.asset(SITE_DIR, { exclude: ['CNAME', '.nojekyll'] })],
      destinationBucket: bucket,
      distribution,
      distributionPaths: ['/*'],
      cacheControl: [s3deploy.CacheControl.maxAge(Duration.minutes(5))],
      logGroup: new logs.LogGroup(this, 'PublishLogs', {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });

    new CfnOutput(this, 'CloudFrontDomain', { value: distribution.distributionDomainName });
  }
}
