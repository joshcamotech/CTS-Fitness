FROM public.ecr.aws/lambda/nodejs:22

# pg_dump must be at least as new as the database server.
RUN dnf install -y postgresql17 && dnf clean all

# The AWS SDK is installed here at locked versions rather than relying on the
# copy inside the base image.
COPY .npmrc package.json package-lock.json ${LAMBDA_TASK_ROOT}/
RUN npm ci --omit=dev --no-audit --no-fund

COPY index.js ${LAMBDA_TASK_ROOT}/

CMD ["index.handler"]
