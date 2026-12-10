import { CfnParameter, Stack, StackProps, Tags } from 'aws-cdk-lib';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { Backups } from './backups';
import { Stage } from './stage';
import { Website } from './website';

export interface EnvironmentStackProps extends StackProps {
  stage: Stage;
  websiteCertificateArn?: string;
}

/** Per-environment resources. Later phases add to this. */
export class EnvironmentStack extends Stack {
  constructor(scope: Construct, id: string, props: EnvironmentStackProps) {
    super(scope, id, props);

    Tags.of(this).add('app', 'cts-fitness');
    Tags.of(this).add('stage', props.stage);

    // CloudFormation will not create an empty stack; this proves the pipeline.
    new ssm.StringParameter(this, 'Stage', {
      parameterName: `/cts/${props.stage}/stage`,
      stringValue: props.stage,
    });

    new Website(this, 'Website', { certificateArn: props.websiteCertificateArn });

    // A deploy parameter, so the address is never committed.
    const alertEmail = new CfnParameter(this, 'AlertEmail', {
      type: 'String',
      noEcho: true,
      description: 'Receives backup alarms',
    });
    new Backups(this, 'Backups', { stage: props.stage, alertEmail: alertEmail.valueAsString });
  }
}
